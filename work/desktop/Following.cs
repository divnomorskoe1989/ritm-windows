using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Map = System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class GoogleCalendar
{
    // This state never crosses the WebView boundary. Recompute it on every write.
    sealed class FollowingPlan {
        public Map Original,Future;
        public string Path,PastRule;
        public bool First,Day,NewMeet,Notify;
        public DateTimeOffset Boundary;
        public int Cancelled;
    }
    const string CannotSplit="Не удалось безопасно разделить это расписание. Откройте встречу в Google Календаре.";

    static DateTimeOffset OriginalStart(Map item,bool day) {
        string value=Str(Child(item,"originalStartTime"),day?"date":"dateTime");
        Check(value!="",CannotSplit);
        return Stamp(value,day);
    }
    static Map SplitTime(DateTimeOffset value,bool day,string zone) {
        if (day) return new Map{{"date",value.ToString("yyyy-MM-dd",Culture)}};
        return new Map{{"dateTime",value.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'",Culture)},{"timeZone",zone}};
    }

    // Count original slots rather than visible occurrences. A moved or cancelled
    // slot still consumes a repetition, even if it is outside the visible week.
    async Task<int> CountEarlier(FollowingPlan plan,int count) {
        string query=plan.Path+"/instances?showDeleted=true&maxResults=2500&fields="+
            Escape("nextPageToken,items(id,originalStartTime,recurringEventId)");
        var slots=new HashSet<DateTimeOffset>();
        var pages=new HashSet<string>();
        string page="";
        int before=0;
        do {
            Check(pages.Add(page),CannotSplit);
            var result=await Api("GET",query+(page==""?"":"&pageToken="+Escape(page)));
            var items=result.ContainsKey("items")?result["items"] as object[]:null;
            if (items!=null) foreach(Map row in items) {
                Check(Str(row,"recurringEventId")==Str(plan.Original,"id"),CannotSplit);
                var time=OriginalStart(row,plan.Day);
                if (slots.Add(time) && time<plan.Boundary) before++;
                Check(slots.Count<=count,CannotSplit);
            }
            page=Str(result,"nextPageToken");
        } while (page!="");
        Check(slots.Contains(plan.Boundary) && slots.Count==count && before>0,CannotSplit);
        return before;
    }
    async Task PrepareFollowing(FollowingPlan plan,string path,Map master,Map chosen) {
        plan.Path=path;
        plan.Original=master;
        var start=Child(master,"start");
        bool day=plan.Day=Str(start,"date")!="";
        string key=day?"date":"dateTime";
        var first=Stamp(Str(start,key),day);
        var at=plan.Boundary=OriginalStart(chosen,day);
        Check(at>=first,CannotSplit);
        plan.First=first==at;
        plan.Future=new Map(master);
        if (plan.First) return;
        var rules=(object[])master["recurrence"];
        string rule=rules.Length==1?rules[0] as string:null;
        Check(rule!=null && Regex.IsMatch(rule,@"^RRULE:FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;|$)") &&
            !Regex.IsMatch(rule,@";(BYHOUR|BYMINUTE|BYSECOND)="),CannotSplit);
        var count=Regex.Match(rule,@";COUNT=([0-9]+)(?=;|$)");
        if (count.Success) {
            int total=RepeatNumber(count.Groups[1].Value,10000);
            int before=await CountEarlier(plan,total);
            plan.PastRule=rule.Replace(count.Value,";COUNT="+before);
            rule=rule.Replace(count.Value,";COUNT="+(total-before));
        } else {
            var until=day?at.AddDays(-1).ToString("yyyyMMdd",Culture):
                at.UtcDateTime.AddSeconds(-1).ToString("yyyyMMdd'T'HHmmss'Z'",Culture);
            plan.PastRule=Regex.Replace(rule,@";UNTIL=[^;]+","")+";UNTIL="+until;
        }
        var duration=Stamp(Str(Child(master,"end"),key),day)-first;
        string zone=Str(start,"timeZone");
        Check(duration>TimeSpan.Zero && (day || zone!=""),CannotSplit);
        plan.Future["start"]=SplitTime(at,day,zone);
        plan.Future["end"]=SplitTime(at+duration,day,zone);
        plan.Future["recurrence"]=new object[]{rule};
        var conference=Child(master,"conferenceData");
        plan.NewMeet=Str(Child(Child(conference,"conferenceSolution"),"key"),"type")=="hangoutsMeet" ||
            Str(master,"hangoutLink").StartsWith("https://meet.google.com/",StringComparison.OrdinalIgnoreCase);
    }
    async Task<FollowingPlan> VerifiedFollowing(Map input,bool cancel) {
        var ev=Child(input,"event");
        var expected=Child(ev,"series");
        Check(Yes(ev,"seriesConfirmed") && Yes(ev,"followingConfirmed") && (!cancel || Yes(ev,"cancelConfirmed")),
            "Подтвердите действие для этой и всех последующих встреч.");
        var plan=new FollowingPlan();
        var preview=await SeriesPreview(input,true,plan);
        CheckSeriesVersion(expected,preview);
        Check(Str(expected,"boundary")==Str(preview,"boundary"),Conflict);
        var guests=new HashSet<string>((List<string>)preview["guests"],StringComparer.OrdinalIgnoreCase);
        CheckRecipients(ev,guests);
        plan.Notify=guests.Count>0;
        return plan;
    }
    Task<Map> SetRecurrence(FollowingPlan plan,object recurrence,string version) {
        Check(version!="" && version!="*",Conflict);
        return Api("PATCH",plan.Path+"?sendUpdates="+(plan.Notify?"all":"none")+
            "&conferenceDataVersion=1&fields=id,etag,recurrence",new Map{{"recurrence",recurrence}},version);
    }
    async Task CancelFollowing(Map input) {
        var plan=await VerifiedFollowing(input,true);
        string tag=Str(plan.Original,"etag");
        if (plan.First) await Api("DELETE",plan.Path+"?sendUpdates=all",null,tag);
        else await SetRecurrence(plan,new[]{plan.PastRule},tag);
    }

    // Rebuild the writable event only. New invitations never claim that a guest
    // accepted the new dates, or expose an RSVP comment from the earlier series.
    static Map Continuation(FollowingPlan plan,Map changes) {
        bool invite,meet;
        var source=plan.Future;
        var edits=WriteData(changes,source,false,true,plan.Notify,out invite,out meet);
        Check(edits.Count!=0,"Сначала измените параметры встречи.");
        Check(!(plan.Notify||invite)||Yes(changes,"inviteConfirmed"),"Подтвердите отправку уведомлений гостям.");
        var data=new Map();
        foreach (var key in new[]{"summary","description","start","end","recurrence","reminders","location","colorId",
            "visibility","transparency","guestsCanInviteOthers","guestsCanSeeOtherGuests","guestsCanModify",
            "attachments","source","status","attendees","extendedProperties"}) {
            object value;
            if ((edits.TryGetValue(key,out value) || source.TryGetValue(key,out value)) && value!=null)
                data[key]=value;
        }
        if (data.ContainsKey("attendees")) {
            var attendees=new List<Map>();
            foreach (Map row in (System.Collections.IEnumerable)data["attendees"]) {
                if (Yes(row,"organizer") || Yes(row,"self") ||
                    SameAddress(Str(row,"email"),Str(Child(source,"organizer"),"email"))) continue;
                attendees.Add(DetailFields(row,"email","displayName","optional","resource","additionalGuests"));
            }
            if (attendees.Count==0) data.Remove("attendees");
            else data["attendees"]=attendees;
        }
        data["id"]=Guid.NewGuid().ToString("N");
        if (plan.NewMeet) data["conferenceData"]=new {createRequest=new {
            requestId=Guid.NewGuid().ToString("N"),conferenceSolutionKey=new {type="hangoutsMeet"}}};
        else Check(Child(source,"conferenceData")==null,CannotSplit);
        return data;
    }

    async Task<Map> WriteFollowing(Map input) {
        var plan=await VerifiedFollowing(input,false);
        var changes=Child(input,"changes");
        string events=Events(input),tag=Str(plan.Original,"etag");
        Check(Yes(changes,"meetingUpdate") && Str(changes,"id")==Str(plan.Original,"id") &&
            Str(changes,"etag")==tag && !changes.ContainsKey("ritmTaskId") && !Yes(changes,"meet") &&
            !changes.ContainsKey("attendees") && !changes.ContainsKey("organizer"),Conflict);
        if (plan.First) return await Write(events,changes,false,false,true,plan.Notify);

        // Validate and prepare *both* requests before touching the parent.
        var data=Continuation(plan,changes);
        var options="?sendUpdates="+(data.ContainsKey("attendees")?"all":"none")+
            "&supportsAttachments=true&conferenceDataVersion=1&fields="+Escape(Fields);
        var trimmed=await SetRecurrence(plan,new[]{plan.PastRule},tag);
        string version=Str(trimmed,"etag");
        Check(Str(trimmed,"id")==Str(plan.Original,"id") && version!="" && version!="*",
            "Проверьте расписание в Google. Не удалось подтвердить сокращение серии.");
        // Calendar has no transaction combining PATCH with POST. Resolve an
        // ambiguous transport result by the generated id, never repeat the POST.
        bool uncertain;
        try {
            var created=await Api("POST",events+options,data,splitInsert:true);
            Check(Str(created,"id")==Str(data,"id"),Conflict);
            return Compact(created);
        } catch (InsertRejected) { uncertain=false; }
          catch (Exception) { uncertain=true; }
        if (uncertain) {
            // A timeout, disconnected client or incomplete response can still
            // mean success. Check for the assigned id before any compensation.
            try {
                for (int attempt=0;attempt<3;attempt++) {
                    if (attempt>0) await Task.Delay(attempt*1000);
                    var found=await Get(events,data);
                    if (found!=null) return found;
                }
            } catch { throw new Notice("Серия сокращена. Не удалось проверить создание продолжения. Проверьте календарь Google перед повторной правкой."); }
        }
        try { await SetRecurrence(plan,plan.Original["recurrence"],version); }
        catch { throw new Notice("Серия сокращена, но продолжение не создано. Не удалось восстановить расписание. Проверьте календарь Google."); }
        throw new Notice("Не удалось создать продолжение. Исходное расписание восстановлено. Проверьте отдельно изменённые даты и уведомления гостей.");
    }
}

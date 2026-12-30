#if CANCEL_TEST
using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Web;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string,object>;

// Standalone test executable. No desktop profile, OAuth grant or network transport.
static class Program {
    public static readonly string Root=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,Guid.NewGuid().ToString("N"));
    public static byte[] Resource(string name) { throw new InvalidOperationException("Unexpected resource access"); }
    static int Main() {
        try {
            new GoogleCalendar(new FakeCalendar()).TestCancellation().GetAwaiter().GetResult();
            return 0;
        } catch(Exception error) {
            Console.Error.WriteLine(error);
            return 1;
        }
    }
}

sealed class FakeCalendar : HttpMessageHandler {
    internal Map saved,master,exception;
    internal Map[] dates;
    internal Map trim,creation,recovery;
    internal bool failPost,loseReply;
    internal Map continuation;
    internal string role;
    internal bool staleOnDelete;
    internal int reads,roles,writes,seriesReads,listReads;
    internal const string SeriesUid="series@example.test";
    readonly JavaScriptSerializer json=new JavaScriptSerializer();
    HttpResponseMessage Reply(object data) {
        return new HttpResponseMessage(HttpStatusCode.OK) { Content=new StringContent(json.Serialize(data)) };
    }
    async Task<HttpResponseMessage> FollowingWrite(HttpRequestMessage request,bool parent) {
        var body=(Map)json.DeserializeObject(await request.Content.ReadAsStringAsync());
        var version=request.Headers.IfMatch.ToString();
        if(HttpUtility.ParseQueryString(request.RequestUri.Query)["sendUpdates"]!="all")
            throw new Exception("Missing series notifications");
        if(parent && request.Method.Method=="PATCH") {
            if(body.Count!=1 || !body.ContainsKey("recurrence") || version!=(writes==1?"\"master1\"":"\"trimmed\""))
                throw new Exception("Only a conditional change of the original recurrence is permitted");
            if(writes==1) trim=body;
            else if(writes==3 && failPost) recovery=body;
            else throw new Exception("Unexpected series write");
            var result=new Map(master);
            result["etag"]="\"trimmed\"";
            result["recurrence"]=body["recurrence"];
            return Reply(result);
        }
        if(!parent && writes==2 && request.Method==HttpMethod.Post && version=="" && trim!=null) {
            creation=body;
            if(failPost) return new HttpResponseMessage(HttpStatusCode.BadRequest);
            continuation=new Map(creation);
            continuation["etag"]="\"continuation1\"";
            continuation["organizer"]=master["organizer"];
            continuation["status"]="confirmed";
            if(loseReply) throw new HttpRequestException("Simulated response loss");
            return Reply(continuation);
        }
        throw new Exception("Unexpected attempt to rewrite the series");
    }
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancel) {
        if(request.Headers.Authorization!=null) throw new Exception("Test requests must not carry credentials");
        string path=request.RequestUri.AbsolutePath;
        var query=HttpUtility.ParseQueryString(request.RequestUri.Query);
        if(request.Method==HttpMethod.Get && path=="/calendar/v3/users/me/calendarList/primary") {
            roles++;
            return Task.FromResult(Reply(new { id="host@example.test", primary=true, accessRole=role }));
        }
        const string events="/calendar/v3/calendars/primary/events";
        if(continuation!=null && request.Method==HttpMethod.Get && path==events+"/"+continuation["id"])
            return Task.FromResult(Reply(continuation));
        if(dates!=null && path==events+"/meeting/instances" && request.Method==HttpMethod.Get) {
            if(query["showDeleted"]!="true") throw new Exception("Cancelled dates count towards COUNT");
            // Deliberately put the chosen date on the second page.
            if(query["pageToken"]==null) return Task.FromResult(Reply(new {items=dates.Take(1),nextPageToken="instance+2"}));
            if(query["pageToken"]!="instance+2") throw new Exception("Wrong instance page");
            return Task.FromResult(Reply(new {items=dates.Skip(1)}));
        }
        if(master!=null && path==events && request.Method==HttpMethod.Get) {
            if(query["singleEvents"]!="false" || query["iCalUID"]!=SeriesUid || query["maxAttendees"]!=null ||
                (dates!=null && query["showDeleted"]!="true"))
                throw new Exception("Expected unexpanded series, all exceptions and complete guest lists");
            listReads++;
            if(query["pageToken"]==null)
                return Task.FromResult(Reply(new { items=new[]{master}, nextPageToken="page+2" }));
            if(query["pageToken"]!="page+2") throw new Exception("Wrong exception page");
            var items=exception==null?new Map[0]:new[]{exception};
            return Task.FromResult(Reply(new { items=items }));
        }
        bool isMaster=master!=null && path==events+"/meeting";
        if(dates!=null && (isMaster || path==events) && request.Method!=HttpMethod.Get && request.Method!=HttpMethod.Delete) {
            writes++;
            return FollowingWrite(request,isMaster);
        }
        if(!isMaster && path!=events+"/"+saved["id"]) throw new Exception("Unexpected destination");
        if(request.Method==HttpMethod.Get) {
            if(query["maxAttendees"]!=null && roles!=0) throw new Exception("Truncated attendee list");
            if(isMaster) { seriesReads++;return Task.FromResult(Reply(master)); }
            reads++;
            return Task.FromResult(Reply(saved));
        }
        writes++;
        if(isMaster!=(master!=null) || (isMaster && ((dates==null?seriesReads!=1:seriesReads<1) || listReads!=2)))
            throw new Exception("The cancellation must recheck the selected scope");
        if(request.Method!=HttpMethod.Delete || request.Content!=null || roles!=1 || reads!=1 ||
            query["sendUpdates"]!="all" || request.Headers.IfMatch.ToString()!=(isMaster?"\"master1\"":"\"v1\""))
            throw new Exception("Expected a single, conditional DELETE with notifications for all guests");
        return Task.FromResult(new HttpResponseMessage(staleOnDelete?HttpStatusCode.PreconditionFailed:HttpStatusCode.NoContent));
    }
}

internal sealed partial class GoogleCalendar {
    readonly FakeCalendar mock;
    Map input,ev;
    internal GoogleCalendar(FakeCalendar transport) {
        http.Dispose();
        http=new HttpClient(mock=transport);
    }
    void Reset() {
        const string id="meeting_20261229T140000Z", tag="\"v1\"";
        mock.writes=mock.reads=mock.roles=mock.seriesReads=mock.listReads=0;
        mock.master=mock.exception=null;
        mock.dates=null;
        mock.trim=mock.creation=mock.recovery=mock.continuation=null;
        mock.failPost=mock.loseReply=false;
        mock.role="owner";
        mock.staleOnDelete=false;
        mock.saved=new Map {
            {"id",id},{"etag",tag},{"status","confirmed"},{"summary","Meeting"},{"eventType","default"},
            {"start",new Map{{"dateTime","2026-12-29T14:00:00Z"}}},
            {"end",new Map{{"dateTime","2026-12-29T14:30:00Z"}}},
            {"organizer",new Map{{"email","host@example.test"},{"self",true}}},
            {"attendees",new object[]{
                new Map{{"email","host@example.test"},{"self",true},{"organizer",true}},
                new Map{{"email","guest@example.test"},{"responseStatus","accepted"}},
                new Map{{"email","other@example.test"},{"optional",true},{"responseStatus","needsAction"}}
            }}
        };
        ev=new Map{{"id",id},{"etag",tag},{"cancelConfirmed",true},
            {"guests",new object[]{"guest@example.test","other@example.test"}}};
        input=new Map{{"calendarId","primary"},{"event",ev}};
    }
    async Task Rejected(string scenario,bool legacy=false) {
        try {
            if(legacy) await Write(Events(input),ev,false,true);
            else await CancelMeeting(input);
        } catch(Notice issue) {
            if(mock.staleOnDelete) {
                if(mock.writes!=1 || issue.Message!=Conflict) throw new Exception("Missing HTTP 412 conflict");
            } else if(mock.writes!=0) throw new Exception("Unexpected mutation: "+scenario);
            return;
        }
        throw new Exception("Expected rejection: "+scenario);
    }
    async Task Confirmed() {
        await CancelMeeting(input);
        if(mock.writes!=1) throw new Exception("Expected exactly one cancellation");
    }
    async Task PrepareSeries(bool guests=true) {
        Reset();
        if(!guests) {
            mock.saved.Remove("attendees");
            ev["guests"]=new object[0];
        }
        mock.saved["iCalUID"]=FakeCalendar.SeriesUid;
        mock.master=new Map(mock.saved);
        mock.master["id"]="meeting";
        mock.master["etag"]="\"master1\"";
        mock.master["recurrence"]=new object[]{"RRULE:FREQ=WEEKLY"};
        mock.saved["recurringEventId"]="meeting";
        mock.saved["originalStartTime"]=mock.saved["start"];
        mock.exception=new Map(mock.saved);
        mock.exception["id"]="meeting_20270105T140000Z";
        mock.exception["etag"]="\"exception1\"";
        mock.exception["start"]=mock.exception["originalStartTime"]=new Map{{"dateTime","2027-01-05T14:00:00Z"}};
        mock.exception["end"]=new Map{{"dateTime","2027-01-05T14:30:00Z"}};
        if(guests) mock.exception["attendees"]=new object[]{
            new Map{{"email","guest@example.test"}},new Map{{"email","special@example.test"}}
        };
        ev.Remove("cancelConfirmed");
        var preview=await SeriesPreview(input);
        if(mock.writes!=0 || mock.seriesReads!=1 || mock.listReads!=2) throw new Exception("Incomplete or unsafe preview");
        ev["series"]=preview;
        ev["guests"]=preview["guests"];
        ev["seriesConfirmed"]=ev["cancelConfirmed"]=true;
        input=(Map)json.DeserializeObject(json.Serialize(input));
        ev=Child(input,"event");
        string[] expected=guests ? new[]{"guest@example.test","other@example.test","special@example.test"} : new string[0];
        var actual=((object[])ev["guests"]).Cast<string>().OrderBy(x=>x);
        if(!actual.SequenceEqual(expected) || Str(Child(ev,"series"),"etag")!="\"master1\"" ||
            Str(Child(ev,"series"),"id")!="meeting" || Str(Child(ev,"series"),"versions")=="")
            throw new Exception("Unexpected preview or guest union");
        mock.reads=mock.roles=mock.seriesReads=mock.listReads=0;
    }
    async Task RejectSeries(string scenario) {
        try { await CancelSeries(input); }
        catch(Notice) {
            if(mock.writes!=0) throw new Exception("Attempted to cancel changed series: "+scenario);
            return;
        }
        throw new Exception("Expected rejection: "+scenario);
    }
    async Task TestSeries() {
        await PrepareSeries();await CancelSeries(input);
        if(mock.writes!=1) throw new Exception("Expected exactly one cancellation of the master");
        await PrepareSeries(false);await CancelSeries(input);
        if(mock.writes!=1) throw new Exception("Expected cancellation of private series");
        await PrepareSeries();ev.Remove("seriesConfirmed");await RejectSeries("unconfirmed series");
        await PrepareSeries();Child(ev,"series")["boundary"]="later";await RejectSeries("following scope passed as whole");
        await PrepareSeries();ev.Remove("cancelConfirmed");await RejectSeries("unconfirmed cancellation");
        await PrepareSeries();mock.role="reader";await RejectSeries("lost access after preview");
        await PrepareSeries();Child(mock.master,"organizer")["self"]=false;await RejectSeries("changed organizer");
        await PrepareSeries();Child(ev,"series")["id"]="different";await RejectSeries("different series");
        await PrepareSeries();mock.master["etag"]="\"master2\"";await RejectSeries("new master version");
        await PrepareSeries();mock.exception["etag"]="\"exception2\"";await RejectSeries("new exception version");
        await PrepareSeries();mock.master["iCalUID"]="other@example.test";await RejectSeries("wrong UID");
        await PrepareSeries();mock.exception["attendees"]=new object[]{new Map{{"email","new@example.test"}}};
        await RejectSeries("changed exception guest");
        await PrepareSeries();mock.exception=null;await RejectSeries("removed exception");
        await PrepareSeries();ev["guests"]=new object[]{"guest@example.test"};await RejectSeries("forged recipients");
        await PrepareSeries();mock.exception["attendeesOmitted"]=true;await RejectSeries("omitted guests");
    }
    static string Rule(Map row) {
        return ((object[])row["recurrence"]).Cast<string>().Single();
    }
    static Map Slot(int day,bool allDay,bool end=false) {
        if(allDay) return new Map{{"date","2026-12-"+(day+(end?1:0))}};
        return new Map{{"dateTime","2026-12-"+day+(end?"T14:30:00Z":"T14:00:00Z")},{"timeZone","UTC"}};
    }
    async Task FollowingFixture(bool first=false,bool allDay=false,bool count=true,bool pastGuest=false,bool cancelled=false) {
        Reset();
        int chosen=first?28:29;
        mock.dates=Enumerable.Range(28,4).Select(n=>new Map {
            {"id","meeting_202612"+n+(allDay?"":"T140000Z")},{"recurringEventId","meeting"},
            {"originalStartTime",Slot(n,allDay)}
        }).ToArray();
        mock.saved["iCalUID"]=FakeCalendar.SeriesUid;
        ((Map)((object[])mock.saved["attendees"])[1])["comment"]="Private RSVP";
        mock.master=new Map(mock.saved) {
            {"recurrence",new object[]{count?"RRULE:FREQ=DAILY;COUNT=4":"RRULE:FREQ=DAILY"}},
            {"description","<b>Original</b>"},{"location","Room 4"},{"guestsCanSeeOtherGuests",false}
        };
        mock.master["id"]="meeting";
        mock.master["etag"]="\"master1\"";
        mock.master["start"]=Slot(28,allDay);
        mock.master["end"]=Slot(28,allDay,true);
        foreach(var field in mock.dates[chosen-28]) mock.saved[field.Key]=field.Value;
        mock.saved["start"]=Slot(chosen,allDay);
        mock.saved["end"]=Slot(chosen,allDay,true);
        ev["id"]=mock.saved["id"];
        if(pastGuest) {
            mock.exception=new Map(mock.saved);
            foreach(var field in mock.dates[0]) mock.exception[field.Key]=field.Value;
            // Moved past the boundary. Its original date still belongs to the old series.
            mock.exception["start"]=Slot(30,allDay);
            mock.exception["end"]=Slot(30,allDay,true);
            mock.exception["attendees"]=new object[]{new Map{{"email","past@example.test"}}};
        }
        if(cancelled) mock.exception=new Map(mock.dates[2]){{"status","cancelled"}};
        ev.Remove("cancelConfirmed");
        var preview=(Map)json.DeserializeObject(json.Serialize(await SeriesPreview(input,true)));
        var draft=Child(preview,"event");
        if(mock.writes!=0 || !preview.ContainsKey("first") || Yes(preview,"first")!=first ||
            (int)preview["cancelled"]!=(cancelled?1:0) || (int)preview["exceptions"]!=0 ||
            Str(preview,"boundary")=="" || Str(draft,"id")!="meeting" ||
            Stamp(Str(draft,"start"),allDay)!=Stamp(Str(Child(mock.saved,"start"),allDay?"date":"dateTime"),allDay) ||
            (count && !Rule(Child(draft,"details")).Contains(first?"COUNT=4":"COUNT=3")))
            throw new Exception("Invalid following-series preview");
        if(!((object[])preview["guests"]).Cast<string>().OrderBy(x=>x).SequenceEqual(((object[])ev["guests"]).Cast<string>()))
            throw new Exception("Preview must exclude earlier guest overrides");
        ev["series"]=new[]{"id","etag","versions","boundary"}.ToDictionary(k=>k,k=>preview[k]);
        ev["seriesConfirmed"]=ev["followingConfirmed"]=ev["cancelConfirmed"]=true;
        mock.reads=mock.roles=mock.seriesReads=mock.listReads=0;
    }
    void PrepareEdit() {
        ev.Remove("cancelConfirmed");
        input["changes"]=new Map {
            {"id","meeting"},{"etag","\"master1\""},{"meetingUpdate",true},{"titleChanged",true},{"title","New meeting"},
            {"timeChanged",false},{"allDay",false},{"start","2026-12-29T14:00:00Z"},{"end","2026-12-29T14:30:00Z"},
            {"timeZone","UTC"},{"guests",ev["guests"]},{"inviteConfirmed",true}
        };
    }
    async Task RejectFollowing(string scenario) {
        try {
            if(input.ContainsKey("changes")) await WriteFollowing(input);
            else await CancelFollowing(input);
        } catch(Notice) {
            if(mock.writes!=0) throw new Exception("Unexpected write: "+scenario);
            return;
        }
        throw new Exception("Expected rejection: "+scenario);
    }
    async Task TestFollowing() {
        await FollowingFixture(pastGuest:true);await CancelFollowing(input);
        if(mock.writes!=1 || Rule(mock.trim)!="RRULE:FREQ=DAILY;COUNT=1") throw new Exception("Wrong COUNT boundary");
        await FollowingFixture(allDay:true,count:false);await CancelFollowing(input);
        if(mock.writes!=1 || Rule(mock.trim)!="RRULE:FREQ=DAILY;UNTIL=20261228") throw new Exception("Wrong all-day boundary");
        await FollowingFixture(count:false);await CancelFollowing(input);
        if(mock.writes!=1 || Rule(mock.trim)!="RRULE:FREQ=DAILY;UNTIL=20261229T135959Z") throw new Exception("Wrong UTC boundary");
        await FollowingFixture(first:true);await CancelFollowing(input);
        if(mock.writes!=1 || mock.trim!=null) throw new Exception("First occurrence must cancel the whole series");
        await FollowingFixture();ev.Remove("followingConfirmed");await RejectFollowing("missing following confirmation");
        await FollowingFixture();ev.Remove("cancelConfirmed");await RejectFollowing("missing cancellation confirmation");
        await FollowingFixture();Child(ev,"series")["boundary"]="later";await RejectFollowing("forged boundary");
        await FollowingFixture();ev["guests"]=new object[0];await RejectFollowing("missing guests");
        await FollowingFixture();mock.master["etag"]="\"master2\"";await RejectFollowing("stale series");
        await FollowingFixture(cancelled:true);mock.exception=null;await RejectFollowing("changed future cancellation");
        await FollowingFixture();PrepareEdit();Child(input,"changes").Remove("inviteConfirmed");await RejectFollowing("no invitation confirmation");
        await FollowingFixture();PrepareEdit();ev.Remove("followingConfirmed");await RejectFollowing("no split confirmation");
        await FollowingFixture();PrepareEdit();Child(ev,"series")["boundary"]="";await RejectFollowing("missing edit boundary");
        await FollowingFixture();PrepareEdit();var result=await WriteFollowing(input);
        var next=mock.creation;
        var guests=((object[])next["attendees"]).Cast<Map>().ToArray();
        if(mock.writes!=2 || Rule(mock.trim)!="RRULE:FREQ=DAILY;COUNT=1" || Rule(next)!="RRULE:FREQ=DAILY;COUNT=3" ||
            Str(result,"id")=="" || Str(result,"id")=="meeting" || Str(next,"summary")!="New meeting" ||
            Str(next,"location")!="Room 4" || Str(next,"description")!="<b>Original</b>" ||
            !false.Equals(next["guestsCanSeeOtherGuests"]) ||
            Stamp(Str(Child(next,"start"),"dateTime"),false)!=Stamp("2026-12-29T14:00:00Z",false) ||
            guests.Any(p=>p.ContainsKey("comment") || p.ContainsKey("responseStatus")) ||
            guests.Length!=2 || !guests.Any(p=>Str(p,"email")=="guest@example.test") ||
            !guests.Any(p=>Str(p,"email")=="other@example.test" && Yes(p,"optional")))
            throw new Exception("Unexpected continuation or metadata loss");
        await FollowingFixture();PrepareEdit();mock.loseReply=true;
        result=await WriteFollowing(input);
        if(mock.writes!=2 || Str(result,"id")!=Str(mock.creation,"id"))
            throw new Exception("Lost reply must be resolved by ID without another write");
        await FollowingFixture();PrepareEdit();mock.failPost=true;
        try { await WriteFollowing(input);throw new Exception("Failed POST reported success"); }
        catch(Notice) {
            if(mock.writes!=3 || mock.recovery==null || Rule(mock.recovery)!=Rule(mock.master))
                throw new Exception("Definitive rejection must restore original recurrence using the trimmed ETag");
        }
        Console.WriteLine("Following OK: COUNT, UTC, all-day, first occurrence, earlier guests, guards, split, private RSVP, lost reply, recovery.");
    }
    void TestTitleNotifications() {
        foreach (var mode in new[]{"empty","organizer","guests"}) {
            Reset();
            bool notify=mode=="guests";
            if(mode=="empty")mock.saved.Remove("attendees");
            if(mode=="organizer")mock.saved["attendees"]=new object[]{((object[])mock.saved["attendees"])[0]};
            if(!notify)ev["guests"]=new object[0];
            ev["title"]="New title";ev["titleChanged"]=true;
            bool invite,meet;
            if(notify) {
                try {
                    WriteData(ev,mock.saved,false,true,false,out invite,out meet);
                    throw new Exception("Guest notifications require confirmation");
                } catch(Notice) {}
                ev["inviteConfirmed"]=true;
            }
            var patch=WriteData(ev,mock.saved,false,true,false,out invite,out meet);
            if(invite!=notify || patch.Count!=1 || Str(patch,"summary")!="New title")
                throw new Exception("Unexpected title update or notifications for "+mode);
        }
        Console.WriteLine("Title changes OK: no attendees, organizer alone, confirmed guests.");
    }
    internal async Task TestCancellation() {
        TestTitleNotifications();
        Reset();await Confirmed();
        Reset();mock.saved["recurringEventId"]="meeting";await Confirmed();
        Reset();ev.Remove("cancelConfirmed");await Rejected("missing confirmation");
        Reset();ev["cancelConfirmed"]=false;await Rejected("declined confirmation");
        Reset();ev["cancelConfirmed"]="true";await Rejected("invalid confirmation type");
        Reset();mock.role="reader";await Rejected("lost write access");
        Reset();Child(mock.saved,"organizer")["self"]=false;await Rejected("guest copy");
        Reset();mock.saved["status"]="cancelled";await Rejected("already cancelled");
        Reset();mock.saved["eventType"]="birthday";await Rejected("special event");
        Reset();mock.saved["recurrence"]=new object[]{"RRULE:FREQ=WEEKLY"};await Rejected("recurring master");
        Reset();mock.saved["extendedProperties"]=new Map{{"private",new Map{{"ritmTaskId","local"}}}};await Rejected("linked task");
        Reset();mock.saved["locked"]=true;await Rejected("locked event");
        Reset();mock.saved["attendeesOmitted"]=true;await Rejected("partial guest list");
        Reset();ev.Remove("guests");await Rejected("missing guest list");
        Reset();ev["guests"]=new object[]{"guest@example.test"};await Rejected("guest missing");
        Reset();ev["guests"]=new object[]{"guest@example.test","other@example.test","GUEST@example.test"};await Rejected("duplicate");
        Reset();ev["guests"]=new object[]{"guest@example.test","new@example.test"};await Rejected("different guests");
        Reset();ev["guests"]=new object[0];mock.saved.Remove("attendees");await Rejected("no guests");
        Reset();ev["guests"]=new object[0];mock.saved["attendees"]=new object[]{((object[])mock.saved["attendees"])[0]};await Rejected("organizer only");
        Reset();ev.Remove("etag");await Rejected("missing version");
        Reset();ev["etag"]="*";await Rejected("wildcard");
        Reset();mock.saved["etag"]="\"v2\"";await Rejected("stale version");
        Reset();mock.staleOnDelete=true;await Rejected("concurrent edit");
        Reset();ev.Remove("cancelConfirmed");ev.Remove("guests");await Rejected("legacy silent delete",true);
        await TestSeries();
        await TestFollowing();
        Console.WriteLine("Cancellation OK: DELETE, all guests, one instance, whole series, guest overrides, guards, ETag, HTTP 412, legacy delete.");
    }
}
#endif

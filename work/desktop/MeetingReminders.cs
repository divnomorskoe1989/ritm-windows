using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Map = System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class GoogleCalendar
{
    static bool CanRemind(Map item) {
        return Str(item,"status")!="cancelled" && !item.ContainsKey("recurrence")
            && (Str(item,"eventType")=="" || Str(item,"eventType")=="default")
            && Str(item,"etag")!="" && LinkedTask(item)=="";
    }

    static void ApplyEventReminders(Map ev,Map data) {
        if (!ev.ContainsKey("reminders")) return;
        var source=Child(ev,"reminders");
        Check(source!=null && source.ContainsKey("useDefault") && source["useDefault"] is bool,
            "Выберите режим напоминаний.");
        bool inherit=Yes(source,"useDefault");
        var result=new Map{{"useDefault",inherit}};
        if (!inherit) {
            Check(source.ContainsKey("overrides"),"Укажите напоминания или выберите «Без напоминаний».");
            var list=ReminderChanges(source["overrides"]);
            var seen=new HashSet<string>();
            foreach (var row in list)
                Check(seen.Add(Str(row,"method")+row["minutes"]),"Удалите повторяющиеся напоминания.");
            result["overrides"]=list;
        } else result["overrides"]=null;
        data["reminders"]=result;
    }

    // A participant can set reminders on their copy. Never patch shared event data here.
    async Task<Map> PersonalReminders(Map input) {
        await EventCalendar(input,true);
        var ev=Child(input,"event");
        string path=EventPath(Events(input),ev,false),tag=Str(ev,"etag");
        Check(tag!="" && tag!="*" && ev.ContainsKey("reminders"),Conflict);
        var data=new Map();
        ApplyEventReminders(ev,data);
        var original=await Api("GET",path+"?fields="+Escape("id,etag,status,recurrence,eventType,extendedProperties(private)"));
        Check(Str(original,"id")==Str(ev,"id") && Str(original,"etag")==tag && CanRemind(original),Conflict);
        var item=await Api("PATCH",path+"?sendUpdates=none&conferenceDataVersion=1&maxAttendees="+GuestLimit+"&fields="+Escape(Fields),data,tag);
        return Compact(item);
    }
}

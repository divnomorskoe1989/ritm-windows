using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text.RegularExpressions;
using Map = System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class GoogleCalendar
{
    const string InvalidRepeat="Проверьте параметры повтора встречи.";
    const string RepeatEnd="Проверьте дату окончания повтора. Она должна включать первую встречу.";

    static int RepeatNumber(string value,int max) {
        int n;
        Check(Int32.TryParse(value,NumberStyles.None,Culture,out n) && n>=1 && n<=max,InvalidRepeat);
        return n;
    }

    static void CheckRepeatEnd(string value,DateTimeOffset start,bool day) {
        DateTimeOffset until;
        Check(value.Length==(day?8:16),"Проверьте дату окончания повтора после изменения типа встречи.");
        Check(DateTimeOffset.TryParseExact(value,day?"yyyyMMdd":"yyyyMMdd'T'HHmmss'Z'",
            Culture,DateTimeStyles.AssumeUniversal,out until) && until>=start,RepeatEnd);
    }

    // Validate only rules supplied by the editor. Google may have more complex rules
    // (including exclusions) which must survive unrelated changes verbatim.
    static void CheckRepeatRule(string rule,DateTimeOffset start,bool day) {
        Check(rule.Length<=256 && rule.StartsWith("RRULE:",StringComparison.Ordinal)
            && Regex.IsMatch(rule,@"\ARRULE:[A-Z0-9=;,]+\z"),InvalidRepeat);
        var fields=new Dictionary<string,string>();
        foreach (var part in rule.Substring(6).Split(';')) {
            var pair=part.Split('=');
            Check(pair.Length==2 && pair[1]!="" && !fields.ContainsKey(pair[0]),InvalidRepeat);
            fields.Add(pair[0],pair[1]);
        }
        Check(fields.ContainsKey("FREQ"),InvalidRepeat);
        string freq=fields["FREQ"];
        Check(freq=="DAILY" || freq=="WEEKLY" || freq=="MONTHLY" || freq=="YEARLY",InvalidRepeat);
        Check(!fields.ContainsKey("UNTIL") || !fields.ContainsKey("COUNT"),InvalidRepeat);
        foreach (var field in fields) {
            string value=field.Value;
            switch (field.Key) {
                case "FREQ": break;
                case "INTERVAL": RepeatNumber(value,365);break;
                case "COUNT": RepeatNumber(value,730);break;
                case "BYDAY":
                    Check(freq=="WEEKLY",InvalidRepeat);
                    var seen=new HashSet<string>();
                    foreach (var weekday in value.Split(','))
                        Check(Regex.IsMatch(weekday,@"\A(MO|TU|WE|TH|FR|SA|SU)\z") && seen.Add(weekday),InvalidRepeat);
                    break;
                case "BYMONTHDAY":
                    Check(freq=="MONTHLY" || freq=="YEARLY",InvalidRepeat);
                    RepeatNumber(value,31);break;
                case "BYMONTH":
                    Check(freq=="YEARLY",InvalidRepeat);
                    RepeatNumber(value,12);break;
                case "UNTIL": CheckRepeatEnd(value,start,day);break;
                default: throw new Notice(InvalidRepeat);
            }
        }
    }

    static void ApplyRecurrence(Map ev,Map data,Map original) {
        bool wasSeries=original!=null && original.ContainsKey("recurrence");
        bool supplied=ev.ContainsKey("recurrence");
        bool timeChange=data.ContainsKey("start");
        if (!supplied && !(wasSeries && timeChange)) return;
        Check(Str(original,"recurringEventId")=="" && LinkedTask(original)=="" && !ev.ContainsKey("ritmTaskId"),
            "Повтор можно настроить у самостоятельной встречи или для всей серии.");

        var start=Child(timeChange?data:original,"start");
        var end=Child(timeChange?data:original,"end");
        bool day=Str(start,"date")!="";
        string key=day?"date":"dateTime";
        var from=Stamp(Str(start,key),day);
        Check(Stamp(Str(end,key),day)>from,"Окончание события должно быть позже начала.");
        var prior=wasSeries?original["recurrence"] as object[]:null;
        if (supplied) {
            var rules=ev["recurrence"] as object[];
            Check(rules!=null && rules.Length==1 && rules[0] is string,InvalidRepeat);
            string rule=(string)rules[0];
            CheckRepeatRule(rule,from,day);
            if (prior==null || prior.Length!=1 || (prior[0] as string)!=rule)
                data["recurrence"]=new[]{rule};
        } else if (prior!=null) {
            foreach (string rule in prior) {
                var match=Regex.Match(rule,@"(?:^RRULE:|;)UNTIL=([^;]+)");
                if (match.Success) CheckRepeatEnd(match.Groups[1].Value,from,day);
            }
        }
        if (day || (wasSeries && !timeChange)) return;

        // DateTime strings have explicit offsets. Keep the organizer's named zone for
        // expansion across daylight-saving changes, even when the editor is elsewhere.
        string zone=Str(Child(original,"start"),"timeZone");
        if (zone=="") zone=Str(ev,"timeZone");
        Check(zone.Length<=128 && Regex.IsMatch(zone,@"\A[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)*\z"),
            "Для повторяющейся встречи нужен часовой пояс.");
        if (!timeChange) {
            // Converting an existing one-off event without moving it.
            data["start"]=start=new Map{{"dateTime",Str(start,"dateTime")}};
            data["end"]=end=new Map{{"dateTime",Str(end,"dateTime")}};
        }
        start["timeZone"]=end["timeZone"]=zone;
    }
}

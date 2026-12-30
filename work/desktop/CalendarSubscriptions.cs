using System;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Map = System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class GoogleCalendar
{
    static void OpenCalendarPage(string url) {
        var uri=new Uri(url);
        Check(SafeLink(url)!="" && uri.IsDefaultPort && (uri.Host=="calendar.google.com" || uri.Host=="www.google.com")
            && uri.AbsolutePath.StartsWith("/calendar/",StringComparison.Ordinal),"Нужна ссылка Google Календаря.");
#if SMOKE
        throw new Notice("В тестовой сборке внешние ссылки отключены.");
#else
        Process.Start(new ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});
#endif
    }

    static void OpenEventPage(string value) {
        Check(SafeLink(value)!="" && Regex.IsMatch(new Uri(value).AbsolutePath,
            @"\A/calendar/(?:u/\d+/)?(?:event|render|r/eventedit(?:/[\w-]+)?)/?\z"),
            "Проверьте ссылку на встречу Google.");
        OpenCalendarPage(value);
    }

    static void OpenSubscriptionPage(Map input) {
        Check(Yes(input,"confirmed"),"Подтвердите переход в Google.");
        string url=Str(input,"feed");
        if (url=="") {
            OpenCalendarPage("https://calendar.google.com/calendar/r/settings/addbyurl");
            return;
        }
        Check(SafeLink(url)!="" && url.Length<=4000,"Укажите адрес календаря HTTPS или webcal.");
        var uri=new Uri(url);
        Check(uri.HostNameType==UriHostNameType.Dns && uri.Host.Contains(".") && !uri.IsLoopback &&
            uri.IsDefaultPort && uri.Fragment=="" && !uri.Host.EndsWith(".local",StringComparison.OrdinalIgnoreCase),
            "Нужен адрес общедоступного календаря.");
        string feed="webcal://"+uri.IdnHost+uri.PathAndQuery;
        OpenCalendarPage("https://calendar.google.com/calendar/r?cid="+Escape(feed));
    }

    async Task Subscribe(Map input,Map output,bool save) {
        Check(canManage,NeedManagement);
        string id=CalendarId(input);
        Check(Regex.IsMatch(id,@"\A[^@\s?&<>"";,]{1,768}@[A-Za-z0-9._-]+\.[A-Za-z0-9-]+\z"),
            "Введите идентификатор календаря или его адрес Google.");
        var list=await Calendars();
        var existing=list.Find(c=>SameAddress(Str(c,"id"),id));
        if (existing!=null) {
            output["existing"]=true;
            output["calendarId"]=Str(existing,"id");
            output["name"]=Str(existing,"name");
            return;
        }
        var info=await Api("GET","calendars/"+Escape(id)+"?fields="+Escape("id,summary,timeZone,etag"),null,null,true);
        Check(info!=null && Str(info,"id")!="" && Str(info,"etag")!="",
            "Нет доступа к календарю. Проверьте ссылку или попросите владельца открыть доступ для этого аккаунта.");
        string target=Str(info,"id");
        string title=CalendarName(info);
        output["calendarId"]=target;
        output["name"]=title;
        output["zone"]=Str(info,"timeZone");
        output["etag"]=Str(info,"etag");
        if (!save) return;
        Check(Yes(input,"confirmed") && SameAddress(id,target) && Str(input,"etag")==Str(info,"etag")
            && title==Str(input,"confirmName"),CalendarConflict);
        var added=await Api("POST","users/me/calendarList?fields=id",new Map{{"id",target},{"selected",true}});
        Check(SameAddress(Str(added,"id"),target),"Проверьте список календарей в Google перед повторной попыткой.");
        output["created"]=true;
    }
}

using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class GoogleCalendar
{
    const string PeopleScopes = "https://www.googleapis.com/auth/contacts.readonly https://www.googleapis.com/auth/contacts.other.readonly";
    const string PeopleUnavailable = "Поиск контактов Google временно недоступен. Можно ввести адрес вручную.";
    const string PeopleDenied = "Google не разрешил поиск контактов. Проверьте разрешения и включение People API в проекте.";
    // Keep only a warmup marker, never the entered text or an address book.
    string warmConnection="";
    DateTime warmUntilUtc;
    readonly object peopleGate=new object();
    volatile int peopleVersion;
    CancellationTokenSource currentPeople;

    int NewPeopleSearch() {
        lock (peopleGate) {
            ++peopleVersion;
            if (currentPeople!=null) currentPeople.Cancel();
            return peopleVersion;
        }
    }

    sealed class PeopleResult {
        internal string warning="";
        internal readonly List<Map> rows=new List<Map>();
    }

    // Never use an arbitrary host, path, read mask, or raw server error supplied by the UI.
    async Task<PeopleResult> SearchDirectory(bool other,string query,string token,CancellationToken cancel) {
        var result=new PeopleResult();
        try {
            string url="https://people.googleapis.com/v1/"+(other ? "otherContacts:search" : "people:searchContacts")
                +"?query="+Escape(query)+"&pageSize="+(query=="" ? "1" : "10")
                +"&readMask=names,emailAddresses&fields=results(person(names(displayName),emailAddresses(value)))";
            using (var request=new HttpRequestMessage(HttpMethod.Get,url)) {
                request.Headers.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",token);
                request.Headers.CacheControl=new System.Net.Http.Headers.CacheControlHeaderValue {NoStore=true};
                using (var response=await http.SendAsync(request,cancel)) {
                    if (!response.IsSuccessStatusCode) {
                        int status=(int)response.StatusCode;
                        result.warning=status==401 || status==403 ? PeopleDenied : status==429
                            ? "Достигнут лимит поиска контактов Google. Повторите позже." : PeopleUnavailable;
                        return result;
                    }
                    var parser=new JavaScriptSerializer {MaxJsonLength=524288,RecursionLimit=12};
                    var data=parser.DeserializeObject(await response.Content.ReadAsStringAsync()) as Map;
                    if (data==null) throw new FormatException();
                    if (query!="") ReadPeople(data,result.rows);
                }
            }
        } catch (Exception) {
            result.warning=PeopleUnavailable;
        }
        return result;
    }

    static object[] PeopleArray(Map map,string key) {
        object values;
        return map!=null && map.TryGetValue(key,out values) && values is object[] ? (object[])values : new object[0];
    }
    static void ReadPeople(Map data,List<Map> rows) {
        foreach (object hit in PeopleArray(data,"results")) {
            var person=Child(hit as Map,"person");
            string name="";
            foreach (object n in PeopleArray(person,"names")) {
                name=Str(n as Map,"displayName").Trim();
                if (name!="") break;
            }
            foreach (object address in PeopleArray(person,"emailAddresses")) {
                string email=Str(address as Map,"value").Trim();
                if (SharingEmail(email)) rows.Add(new Map{{"name",name},{"email",email}});
            }
        }
    }
    static List<Map> Suggestions(PeopleResult[] sources,string query) {
        var unique=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var matches=new List<Map>();
        // A contact can have several addresses. Prefer the one the user has started entering.
        foreach (bool prefix in new[]{true,false})
            foreach (var source in sources)
                foreach (var row in source.rows) {
                    var email=Str(row,"email");
                    if (email.StartsWith(query,StringComparison.OrdinalIgnoreCase)!=prefix || !unique.Add(email)) continue;
                    matches.Add(row);
                    if (matches.Count==10) return matches;
                }
        return matches;
    }

    async Task<PeopleResult[]> BothDirectories(string text,string token,CancellationToken cancel) {
        return await Task.WhenAll(SearchDirectory(false,text,token,cancel),SearchDirectory(true,text,token,cancel));
    }
    async Task CheckPeopleApi(string token,string connection) {
        using (var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(8))) {
            var probe=await BothDirectories("",token,timeout.Token);
            foreach (var source in probe)
                Check(source.warning=="",source.warning+" Прежнее подключение календаря сохранено.");
            warmConnection=connection;
            warmUntilUtc=DateTime.UtcNow.AddMinutes(5);
        }
    }

    async Task PeopleSearch(Map input,Map output,int version) {
        output["people"]=new object[0];
        if (version!=peopleVersion) return;
        if (!canContacts) {
            output["warning"]="Разрешите «Ритму» читать контакты Google.";
            return;
        }
        string query=Str(input,"query").Trim(),connection=Str(input,"connectionId");
        if (query.Length>254 || query.IndexOfAny(new[]{'\r','\n','\0'})>=0) return;
        bool warm=connection==warmConnection && DateTime.UtcNow<warmUntilUtc;
        if (warm && query=="") return;
        string token;
        try { token=await Access(false); }
        catch (Exception) { output["warning"]=PeopleUnavailable;return; }
        using (var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(5))) {
            lock (peopleGate) {
                if (version!=peopleVersion) return;
                currentPeople=timeout;
            }
            // The grant is already checked. Don't hold up calendar reads or writes while typing.
            queue.Release();
            try {
                await LookupPeople(output,query,connection,token,warm,version,timeout.Token);
            } catch (Exception) {
                output["warning"]=PeopleUnavailable;
            } finally {
                lock (peopleGate) { if (currentPeople==timeout) currentPeople=null; }
            }
            await queue.WaitAsync();
        }
    }
    async Task LookupPeople(Map output,string query,string connection,string token,bool warm,int version,CancellationToken cancel) {
        if (!warm) {
            var probe=await BothDirectories("",token,cancel);
            if (version!=peopleVersion) return;
            if (probe[0].warning=="" && probe[1].warning=="") {
                warmConnection=connection;
                warmUntilUtc=DateTime.UtcNow.AddMinutes(5);
            } else if (query=="" || (probe[0].warning!="" && probe[1].warning!="")) {
                output["warning"]=probe[0].warning!="" ? probe[0].warning : probe[1].warning;
                return;
            }
        }
        if (query=="") return;
        var sources=await BothDirectories(query,token,cancel);
        if (version!=peopleVersion) return;
        output["people"]=Suggestions(sources,query);
        if (sources[0].warning!="" || sources[1].warning!="")
            output["warning"]=sources[0].warning!="" && sources[1].warning!="" ? sources[0].warning
                : "Google вернул только часть контактов. Можно ввести адрес вручную.";
    }
}

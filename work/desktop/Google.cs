using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Map = System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class GoogleCalendar
{
    const string AllEvents = "https://www.googleapis.com/auth/calendar.events";
    const string EventsScope = AllEvents+".owned";
    const string ListScope = "https://www.googleapis.com/auth/calendar.calendarlist";
    const string Scope = EventsScope+" "+ListScope+".readonly";
    const string AclScope = "https://www.googleapis.com/auth/calendar.acls";
    const string SharingScope = EventsScope+" "+ListScope+" https://www.googleapis.com/auth/calendar.calendars "+AclScope;
    const string ManageScope = SharingScope+".readonly";
    const string Calendar = "https://www.googleapis.com/calendar/v3/";
    const string InvalidClient = "Выберите JSON-файл клиента OAuth для настольного приложения из Google Cloud.";
    const string NeedClient = "Сначала настройте подключение Google Календаря. Выберите JSON-файл клиента OAuth для настольного приложения.";
    // Keep write checks independent of the richer, read-only event view.
    const string WriteCheckFields = "id,etag,status,organizer(self),attendees(self),attendeesOmitted,locked,eventType,recurrence,extendedProperties(private)";
    const string Fields = "id,etag,summary,description,start,end,endTimeUnspecified,status,locked,eventType,recurrence,recurringEventId,originalStartTime,extendedProperties(private),"
        + "organizer(displayName,email,self),creator(displayName,email,self),attendees(id,displayName,email,responseStatus,self,optional,organizer,resource,comment,additionalGuests),"
        + "attendeesOmitted,guestsCanInviteOthers,guestsCanModify,guestsCanSeeOtherGuests,location,htmlLink,hangoutLink,"
        + "conferenceData(conferenceSolution(name),entryPoints(entryPointType,uri,label),createRequest(status(statusCode))),"
        + "attachments(fileUrl,title,mimeType),source(title,url),visibility,transparency,colorId,created,updated,reminders(useDefault,overrides(method,minutes)),"
        + "workingLocationProperties(type,customLocation(label),officeLocation(label)),focusTimeProperties(autoDeclineMode,chatStatus,declineMessage),"
        + "outOfOfficeProperties(autoDeclineMode,declineMessage),birthdayProperties(type,customTypeName)";
    const int GuestLimit=200;
    const string SharedFields = "id,etag,summary,description,location,timeZone,dataOwner";
    const string EntryFields = SharedFields+",summaryOverride,primary,accessRole,backgroundColor,deleted,hidden,selected,defaultReminders(method,minutes)";
    const string CalendarConflict = "Настройки календаря уже изменились в Google. Обновите список и откройте календарь заново.";
    const string NeedManagement = "Разрешите «Ритму» управлять календарями в Google.";
    const string NeedSharing = "Разрешите «Ритму» управлять доступом к календарям в Google.";
    const string AclConflict = "Права доступа изменились. Обновите список и проверьте его перед повторной попыткой.";
    const string Conflict = "Событие уже изменилось в Google. Обновите календарь и повторите действие.";
    const string Reconnect = "Подключите Google Календарь заново.";
    static readonly CultureInfo Culture = CultureInfo.InvariantCulture;
    static readonly string Filename = Path.Combine(Program.Root,"calendar.dat");
    static readonly string ClientFilename = Path.Combine(Program.Root,"calendar-client.dat");
    static readonly string PersonalFilename = Path.Combine(Program.Root,"calendar-personal.dat");
    static GoogleCalendar() {
        // Older .NET Framework defaults can otherwise negotiate only pre-TLS 1.2.
        if ((int)ServicePointManager.SecurityProtocol!=0)
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
    }
    readonly SemaphoreSlim queue = new SemaphoreSlim(1,1);
    readonly JavaScriptSerializer json = new JavaScriptSerializer {MaxJsonLength=8388608, RecursionLimit=30};
    readonly HttpClient http = new HttpClient(new HttpClientHandler {AllowAutoRedirect=false,UseCookies=false}) {
        Timeout=TimeSpan.FromSeconds(25), MaxResponseContentBufferSize=8388608
    };
    string access, accessConnection;
    bool canManage, canShare, canReadOthers, canWriteOthers, canContacts;
    DateTime expiresUtc;

    class Notice : Exception { internal Notice(string text):base(text) {} }
    sealed class InsertRejected : Notice { internal InsertRejected():base("Google отклонил создание продолжения.") {} }
    static string Str(Map m,string key) {
        object item;
        return m != null && m.TryGetValue(key,out item) ? (item as string ?? "") : "";
    }
    static Map Child(Map m,string key) {
        object item;
        return m != null && m.TryGetValue(key,out item) ? item as Map : null;
    }
    static bool Yes(Map m,string key) {
        return m != null && m.ContainsKey(key) && true.Equals(m[key]);
    }
    static string Escape(string value) { return Uri.EscapeDataString(value); }
    static string Base64Url(byte[] value) {
        return Convert.ToBase64String(value).TrimEnd('=').Replace('+','-').Replace('/','_');
    }
    static string RandomString() {
        byte[] bytes = new byte[32];
        using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(bytes);
        return Base64Url(bytes);
    }
    static void Check(bool valid,string text) { if (!valid) throw new Notice(text); }

    void Store(string path,Map data) {
        var plain = Encoding.UTF8.GetBytes(json.Serialize(data));
        var encoded = ProtectedData.Protect(plain,null,DataProtectionScope.CurrentUser);
        Directory.CreateDirectory(Program.Root);
        var temp = path+"."+Guid.NewGuid().ToString("N")+".new";
        try {
            File.WriteAllBytes(temp,encoded);
            if (File.Exists(path)) File.Replace(temp,path,null); else File.Move(temp,path);
        } finally { if (File.Exists(temp)) File.Delete(temp); }
    }
    Map Load(string path) {
        var bytes = ProtectedData.Unprotect(File.ReadAllBytes(path),null,DataProtectionScope.CurrentUser);
        return json.DeserializeObject(Encoding.UTF8.GetString(bytes)) as Map;
    }
    static Map ClientFields(string id,string secret) {
        Check(Regex.IsMatch(id,@"\A[A-Za-z0-9._-]{1,250}\.apps\.googleusercontent\.com\z")
            && Regex.IsMatch(secret,@"\A[!-~]{1,1024}\z"),InvalidClient);
        return new Map {{"id",id},{"secret",secret}};
    }
    Map ParseClient(string data) {
        Map installed;
        try { installed=Child(json.DeserializeObject(data.TrimStart('\uFEFF')) as Map,"installed"); }
        catch {throw new Notice(InvalidClient);}
        return ClientFields(Str(installed,"client_id"),Str(installed,"client_secret"));
    }
    internal void ConfigureFile(string path) {
        Check(!File.Exists(Filename),"Отключите Google Календарь перед заменой настроек клиента.");
        Check(File.Exists(path) && new FileInfo(path).Length<=65536,InvalidClient);
        Store(ClientFilename,ParseClient(File.ReadAllText(path)));
    }
    void Configure(Form owner) {
        Check(!File.Exists(Filename),"Отключите Google Календарь перед заменой настроек клиента.");
        using (var dialog = new OpenFileDialog { Filter="OAuth Desktop (*.json)|*.json", Title="Выберите JSON-файл OAuth клиента Google", RestoreDirectory=true }) {
            Check(dialog.ShowDialog(owner)==DialogResult.OK,"Настройка отменена.");
            ConfigureFile(dialog.FileName);
        }
    }
    Map PersonalClient() {
        try {
            if (!File.Exists(PersonalFilename) || new FileInfo(PersonalFilename).Length>65536) return null;
            var profile=Load(PersonalFilename);
            return ClientFields(Str(profile,"id"),Str(profile,"secret"));
        } catch { return null; }
    }
    Map Client() { return Client(PersonalClient()); }
    Map Client(Map personal) {
        if (personal!=null) return personal;
        Check(File.Exists(ClientFilename),NeedClient);
        var config=Load(ClientFilename);
        return ClientFields(Str(config,"id"),Str(config,"secret"));
    }
    string Connection(out string clientId) {
        clientId="";
        canManage=canShare=canReadOthers=canWriteOthers=canContacts=false;
        if (!File.Exists(Filename)) return "";
        var config=Load(Filename);
        Check(Str(config,"refresh")!="",Reconnect);
        var client=ClientFields(Str(config,"id"),Str(config,"secret"));
        if (Str(config,"connectionId")=="") {
            // Only legacy grants need migration. Never copy a new personal client into the fallback.
            if (!File.Exists(ClientFilename)) Store(ClientFilename,client);
            config["connectionId"]=Guid.NewGuid().ToString("N");
            Store(Filename,config);
        }
        clientId=Str(config,"id");
        canManage=Yes(config,"canManage");
        canShare=canManage && Yes(config,"canShare");
        canWriteOthers=Yes(config,"canWriteOthers");
        canReadOthers=canWriteOthers || Yes(config,"canReadOthers");
        canContacts=Yes(config,"canContacts");
        return Str(config,"connectionId");
    }

    internal async Task<string> Handle(Form owner,string payload) {
        Map input;
        try { input = json.DeserializeObject(payload) as Map; }
        catch {return null;}
        var cmd = Str(input,"cmd");
        if (cmd=="seed") {
            string path = Path.Combine(Program.Root,"initial.bin");
            var personal=PersonalClient();
            bool active=false,contacts=false;
            if (File.Exists(Filename)) {
                try {
                    var grant=Load(Filename);
                    active=personal!=null && Str(grant,"refresh")!="" && Str(grant,"id")==Str(personal,"id");
                    contacts=Str(grant,"refresh")!="" && Yes(grant,"canContacts");
                } catch { }
            }
            var seedOutput=new Map{{"cmd","seed"},{"data",null},{"personalAvailable",personal!=null},{"personalActive",active},{"canContacts",contacts}};
            try {
                if (File.Exists(path)) {
                    var plain = ProtectedData.Unprotect(File.ReadAllBytes(path),null,DataProtectionScope.CurrentUser);
                    seedOutput["data"] = json.DeserializeObject(Encoding.UTF8.GetString(plain)) as Map;
                }
                return json.Serialize(seedOutput);
            } catch {
                seedOutput["data"]=null;
                seedOutput["error"]="Не удалось прочитать начальные данные.";
                return json.Serialize(seedOutput);
            }
        }
        var id = Str(input,"requestId");
        if (id.Length > 240 || !Regex.IsMatch(cmd,@"\Ag(Status|Configure|Connect|ManageConnect|SharingConnect|OtherConnect|OtherWriteConnect|ContactsConnect|PeopleSearch|Disconnect|Calendars|CalendarCreate|CalendarAccess|AclWrite|CalendarUpdate|CalendarDelete|CalendarUnsubscribe|CalendarPreview|CalendarSubscribe|FeedPage|OpenEvent|Read|Get|Reminders|Write|Delete|CancelMeeting|SeriesPreview|CancelSeries|WriteSeries|FollowingPreview|CancelFollowing|WriteFollowing)\z")) return null;
        var output = new Map{{"cmd",cmd},{"requestId",id}};
        int searchVersion=cmd=="gPeopleSearch" || cmd=="gDisconnect" || cmd=="gConnect" || cmd=="gContactsConnect" ? NewPeopleSearch() : 0;
        await queue.WaitAsync();
        try {
            if (cmd!="gDisconnect" || Str(input,"connectionId")!="") {
                string clientId;
                string current=Connection(out clientId);
                Check(Str(input,"connectionId")=="" || Str(input,"connectionId")==current,
                    "Подключение Google изменилось. Обновите календарь.");
                if (cmd=="gFollowingPreview" || cmd=="gWriteFollowing" || cmd=="gCancelFollowing" ||
                    cmd=="gSeriesPreview" || cmd=="gCancelSeries" || cmd=="gWriteSeries" || cmd=="gCancelMeeting" || cmd=="gContactsConnect" || cmd=="gPeopleSearch" ||
                    cmd=="gReminders" || cmd=="gCalendarPreview" || cmd=="gCalendarSubscribe" || cmd=="gFeedPage" || cmd=="gOpenEvent" ||
                    cmd=="gManageConnect" || cmd=="gSharingConnect" || cmd=="gAclWrite" ||
                    cmd=="gOtherConnect" || cmd=="gOtherWriteConnect" || cmd=="gCalendarUnsubscribe" ||
                    cmd=="gCalendarCreate" || cmd=="gCalendarUpdate" || cmd=="gCalendarDelete" || cmd=="gCalendarAccess")
                    Check(current!="" && Str(input,"connectionId")==current,Reconnect);
            }
            switch (cmd) {
                case "gStatus": break;
                case "gConfigure": Configure(owner); break;
                case "gConnect": case "gManageConnect": case "gSharingConnect":
                case "gOtherConnect": case "gOtherWriteConnect": case "gContactsConnect": await Connect(cmd); break;
                case "gPeopleSearch": await PeopleSearch(input,output,searchVersion); break;
                case "gDisconnect":
                    File.Delete(Filename);
                    access = null;
                    break;
                case "gCalendars": output["calendars"] = await Calendars(); break;
                case "gCalendarPreview": case "gCalendarSubscribe":
                    await Subscribe(input,output,cmd=="gCalendarSubscribe");
                    break;
                case "gFeedPage": OpenSubscriptionPage(input); break;
                case "gOpenEvent": OpenEventPage(Str(input,"url")); break;
                case "gCalendarCreate":
                    Check(canManage,NeedManagement);
                    output["createdId"]=await CreateCalendar(Child(input,"changes"));
                    break;
                case "gCalendarAccess":
                    Check(canManage,NeedManagement);
                    await CalendarAccess(input,output);
                    break;
                case "gAclWrite":
                    Check(canShare,NeedSharing);
                    await ChangeAccess(input);
                    break;
                case "gCalendarUpdate": case "gCalendarDelete":
                    Check(canManage,NeedManagement);
                    await ChangeCalendar(input,cmd=="gCalendarDelete");
                    break;
                case "gCalendarUnsubscribe":
                    Check(canManage,NeedManagement);
                    await Unsubscribe(input);
                    break;
                case "gRead": output["events"] = await Read(input); break;
                case "gReminders": output["event"]=await PersonalReminders(input); break;
                case "gGet":
                    var calendar=await EventCalendar(input,false);
                    var item = await Get(Events(input),Child(input,"event"));
                    if (item==null) {
                        // A missing calendar is not a deleted event. Avoid severing links on lost access.
                        string calendarId=CalendarId(input);
                        var entry=await Api("GET","users/me/calendarList/"+Escape(calendarId)+"?fields=id,deleted,accessRole");
                        Check((calendarId=="primary" || Str(entry,"id")==calendarId) && !Yes(entry,"deleted") &&
                            Str(entry,"accessRole")==Str(calendar,"accessRole"),
                            "Календарь недоступен. Обновите список календарей.");
                        output["notFound"]=output["missing"]=true;
                    } else {
                        if (!CanWrite(Str(calendar,"accessRole"))) {
                            item["readOnly"]=true;
                            item["canEditMeeting"]=item["canRemind"]=false;
                        }
                        output["event"]=item;
                    }
                    break;
                case "gWrite":
                    Check(input.ContainsKey("create") && input["create"] is bool,"Выберите создание или изменение события.");
                    if (Yes(Child(input,"event"),"meetingUpdate")) Check(Str(input,"connectionId")!="",Reconnect);
                    await EventCalendar(input,true);
                    output["event"] = await Write(Events(input),Child(input,"event"),Yes(input,"create"),false);
                    break;
                case "gFollowingPreview": output["series"]=await SeriesPreview(input,true); break;
                case "gCancelFollowing": await CancelFollowing(input); break;
                case "gWriteFollowing": output["event"]=await WriteFollowing(input); break;
                case "gSeriesPreview": output["series"]=await SeriesPreview(input); break;
                case "gCancelSeries": await CancelSeries(input); break;
                case "gWriteSeries": output["event"]=await WriteSeries(input); break;
                case "gCancelMeeting": await CancelMeeting(input); break;
                case "gDelete":
                    await EventCalendar(input,true);
                    await Write(Events(input),Child(input,"event"),false,true);
                    break;
            }
        }
        catch (Notice ex) { output["error"] = ex.Message; }
        catch (CryptographicException) { output["error"] = Reconnect; }
        catch (TaskCanceledException) { output["error"] = "Google не ответил вовремя. Обновите календарь и проверьте результат."; }
        catch (HttpRequestException) { output["error"] = "Нет связи с Google. Проверьте подключение и обновите календарь."; }
        catch (IOException) { output["error"] = "Не удалось прочитать или сохранить настройки Google на этом компьютере."; }
        catch (UnauthorizedAccessException) { output["error"] = "Нет доступа к локальным настройкам Google."; }
        catch { output["error"] = "Не удалось выполнить запрос. Проверьте подключение к Google Календарю."; }
        finally {
            string current="",clientId="";
            bool configured=false;
            var personal=PersonalClient();
            try {current=Connection(out clientId);} catch {if (!output.ContainsKey("error")) output["error"]=Reconnect;}
            try {configured=Client(personal)!=null;} catch {if (File.Exists(ClientFilename) && !output.ContainsKey("error")) output["error"]=InvalidClient;}
            output["personalAvailable"]=personal!=null;
            output["personalActive"]=current!="" && personal!=null && Str(personal,"id")==clientId;
            output["configured"]=configured;
            output["bundled"]=false;
            output["connected"]=current!="";
            output["canManage"]=current!="" && canManage;
            output["canShare"]=current!="" && canShare;
            output["canReadOthers"]=current!="" && canReadOthers;
            output["canWriteOthers"]=current!="" && canWriteOthers;
            output["canContacts"]=current!="" && canContacts;
            if (cmd=="gPeopleSearch" && (!canContacts || Str(input,"connectionId")!=current || searchVersion!=peopleVersion))
                output["people"]=new object[0];
            output["connectionId"]=current;
            queue.Release();
        }
        try { return json.Serialize(output); }
        catch { return json.Serialize(new {cmd=cmd,requestId=id,configured=output["configured"],bundled=false,
            personalAvailable=output["personalAvailable"],personalActive=output["personalActive"],
            canReadOthers=output["canReadOthers"],canWriteOthers=output["canWriteOthers"],canContacts=output["canContacts"],
            connected=output["connected"],canManage=output["canManage"],canShare=output["canShare"],connectionId=output["connectionId"],error="Слишком много событий. Выберите меньший интервал."}); }
    }

    static async Task<string> ReceiveCallback(TcpListener server,string state,string redirect) {
        var deadline = Task.Delay(TimeSpan.FromMinutes(3));
        while (!deadline.IsCompleted) {
            var pending = server.AcceptTcpClientAsync();
            if (await Task.WhenAny(pending,deadline) != pending) break;
            using (var socket = await pending) {
                try {
                    var stream = socket.GetStream();
                    var data = new byte[16384];
                    var limit = Task.Delay(3500);
                    int count = 0;
                    string request = "";
                    while (count < data.Length && !request.Contains("\r\n\r\n")) {
                        var read = stream.ReadAsync(data,count,data.Length-count);
                        if (await Task.WhenAny(read,limit,deadline) != read) break;
                        int size = await read;
                        if (size == 0) break;
                        count += size;
                        request = Encoding.ASCII.GetString(data,0,count);
                    }
                    var line = Regex.Match(request,@"^GET /\?([^ ]+) HTTP/1\.[01]\r\n");
                    if (!line.Success || !request.Contains("\r\n\r\n") ||
                        request.IndexOf("\r\nHost: " + new Uri(redirect).Authority + "\r\n",StringComparison.OrdinalIgnoreCase) < 0) continue;
                    var query = HttpUtility.ParseQueryString(line.Groups[1].Value);
                    if (query["state"] != state) continue;
                    string code = query["code"];
                    bool ok = !String.IsNullOrWhiteSpace(code) && query["error"] == null;
                    string message = ok ? "Вернитесь в «Ритм», чтобы проверить подключение." : "Доступ не предоставлен. Можно закрыть эту вкладку.";
                    byte[] page = Encoding.UTF8.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'\r\nConnection: close\r\n\r\n<!doctype html><title>Ритм</title><p>" + message + "</p>");
                    try { await stream.WriteAsync(page,0,page.Length); } catch (IOException) {}
                    Check(ok,"Доступ к Google Календарю не предоставлен.");
                    return code;
                } catch (IOException) {}
            }
        }
        throw new Notice("Время для входа истекло. Подключите аккаунт ещё раз.");
    }

    async Task Connect(string cmd) {
#if SMOKE
        await Task.Yield();
        throw new Notice("Для тестовой сборки вход отключён.");
#else
        // Desktop consent always requests the complete set of permissions for this mode.
        // A permission change must use the current grant's client and the same Google account.
        bool upgrade=cmd!="gConnect";
        bool sharing=upgrade && (canShare || cmd=="gSharingConnect");
        bool manage=upgrade && (canManage || sharing || cmd=="gManageConnect");
        bool writeOthers=upgrade && (canWriteOthers || cmd=="gOtherWriteConnect");
        bool readOthers=upgrade && (canReadOthers || writeOthers || cmd=="gOtherConnect");
        bool contacts=upgrade && (canContacts || cmd=="gContactsConnect");
        var client = upgrade ? Load(Filename) : Client();
        string primary=upgrade ? await PrimaryId() : "";
        string scopes=sharing ? SharingScope : manage ? ManageScope : Scope;
        if (writeOthers) scopes=scopes.Replace(EventsScope,AllEvents);
        else if (readOthers) scopes+=" "+AllEvents+".readonly";
        if (contacts) scopes+=" "+PeopleScopes;
        string clientId = Str(client,"id"), secret = Str(client,"secret");
        var state = RandomString();
        var verifier = RandomString();
        string challenge;
        using (var hash = SHA256.Create()) challenge = Base64Url(hash.ComputeHash(Encoding.ASCII.GetBytes(verifier)));
        var server = new TcpListener(IPAddress.Loopback,0);
        string redirect,code;
        try {
            server.Start();
            redirect = "http://127.0.0.1:" + ((IPEndPoint)server.LocalEndpoint).Port + "/";
            string url = "https://accounts.google.com/o/oauth2/v2/auth?response_type=code&access_type=offline&prompt=consent%20select_account&client_id=" + Escape(clientId)
                + "&scope=" + Escape(scopes) + "&redirect_uri=" + Escape(redirect) + "&state=" + state + "&code_challenge_method=S256&code_challenge=" + challenge;
            Process.Start(new ProcessStartInfo(url) {UseShellExecute=true});
            code = await ReceiveCallback(server,state,redirect);
        } finally {server.Stop();}
        var tokens = await Token(new Dictionary<string,string> {
            {"grant_type","authorization_code"},{"client_id",clientId},{"client_secret",secret},
            {"redirect_uri",redirect},{"code",code},{"code_verifier",verifier}
        });
        Check(Str(tokens,"refresh_token")!="","Google не предоставил длительный доступ. Повторите вход.");
        string granted=Str(tokens,"scope");
        if (upgrade || granted!="") {
            var permissions=new HashSet<string>(granted.Split(' '),StringComparer.Ordinal);
            if (permissions.Contains(ListScope)) permissions.Add(ListScope+".readonly");
            if (permissions.Contains(AclScope)) permissions.Add(AclScope+".readonly");
            if (permissions.Contains(AllEvents)) {
                permissions.Add(EventsScope);
                permissions.Add(AllEvents+".readonly");
            }
            foreach(string scope in scopes.Split(' '))
                Check(permissions.Contains(scope),upgrade ? "Google не выдал все запрошенные разрешения. Прежнее подключение сохранено."
                    : "Для синхронизации разрешите доступ к своим событиям и списку календарей.");
        }
        if (upgrade) Check(String.Equals(primary,await PrimaryId(Str(tokens,"access_token")),StringComparison.OrdinalIgnoreCase),
            "Выбран другой аккаунт Google. Прежнее подключение сохранено. Выберите уже подключённый аккаунт.");
        if (cmd=="gContactsConnect") await CheckPeopleApi(Str(tokens,"access_token"),Str(client,"connectionId"));
        var config = new Map {{"id",clientId},{"secret",secret},{"refresh",Str(tokens,"refresh_token")},
            {"connectionId",upgrade ? Str(client,"connectionId") : Guid.NewGuid().ToString("N")},{"canManage",manage},{"canShare",sharing},
            {"canReadOthers",readOthers},{"canWriteOthers",writeOthers},{"canContacts",contacts}};
        // The previous grant and its cached token remain intact until the new grant is committed.
        Store(Filename,config);
        Cache(tokens,Str(config,"connectionId"));
#endif
    }
    async Task<Map> Token(Dictionary<string,string> form,bool clearInvalidGrant=true) {
        using (var body = new FormUrlEncodedContent(form))
        using (var response = await http.PostAsync("https://oauth2.googleapis.com/token",body)) {
            if (clearInvalidGrant && response.StatusCode==HttpStatusCode.BadRequest && form["grant_type"]=="refresh_token") {
                var details = json.DeserializeObject(await response.Content.ReadAsStringAsync()) as Map;
                if (Str(details,"error")=="invalid_grant") { File.Delete(Filename); access=null; }
            }
            Check(response.IsSuccessStatusCode,Reconnect);
            var data = json.DeserializeObject(await response.Content.ReadAsStringAsync()) as Map;
            Check(Str(data,"access_token")!="",Reconnect);
            return data;
        }
    }
    void Cache(Map tokens,string connection) {
        int ttl;
        if (!tokens.ContainsKey("expires_in") || !Int32.TryParse(Convert.ToString(tokens["expires_in"],Culture),out ttl) || ttl<0) ttl=300;
        expiresUtc = DateTime.UtcNow.AddSeconds(Math.Min(ttl,3600)-60);
        access = Str(tokens,"access_token");
        accessConnection = connection;
    }
    async Task<string> Access(bool clearInvalidGrant=true) {
        Check(File.Exists(Filename),Reconnect);
        // Refresh with the active grant's original client, even if a different client is now preferred.
        var config = Load(Filename);
        string connection=Str(config,"connectionId");
        Check(connection!="" && Str(config,"refresh")!="",Reconnect);
        if (accessConnection==connection && !String.IsNullOrEmpty(access) && expiresUtc > DateTime.UtcNow) return access;
        Cache(await Token(new Dictionary<string,string> {
            {"grant_type","refresh_token"},{"client_id",Str(config,"id")},{"client_secret",Str(config,"secret")},{"refresh_token",Str(config,"refresh")}
        },clearInvalidGrant),connection);
        return access;
    }

    async Task<Map> Api(string method,string path,Map body=null,string etag=null,bool allowMissing=false,string candidateToken=null,bool splitInsert=false) {
        for (int attempt=0;attempt<2;attempt++) {
            using (var request = new HttpRequestMessage(new HttpMethod(method),Calendar+path)) {
#if !CANCEL_TEST
                request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",candidateToken ?? await Access());
#endif
                if (etag!=null) request.Headers.IfMatch.Add(new System.Net.Http.Headers.EntityTagHeaderValue(etag));
                if (body!=null) request.Content = new StringContent(json.Serialize(body),Encoding.UTF8,"application/json");
                using (var response = await http.SendAsync(request)) {
                    if (method=="POST" && path.StartsWith("users/me/calendarList?",StringComparison.Ordinal) && !response.IsSuccessStatusCode) {
                        if ((int)response.StatusCode==409) throw new Notice("Календарь уже в списке. Обновите список в «Ритме».");
                        if ((int)response.StatusCode==403 || (int)response.StatusCode==404 || (int)response.StatusCode==400)
                            throw new Notice("Google не разрешил подписку. Проверьте адрес и доступ к календарю.");
                    }
                    if (method!="GET" && (path.Contains("/acl?") || path.Contains("/acl/"))) {
                        switch ((int)response.StatusCode) {
                            case 400: throw new Notice("Google отклонил правило. Проверьте адрес и выбранные права.");
                            case 403: throw new Notice("Google не разрешил изменить доступ. Проверьте права и ограничения аккаунта.");
                            case 404: case 409: case 410: case 412: throw new Notice(AclConflict);
                        }
                    }
                    if (splitInsert && (int)response.StatusCode>=400 &&
                        (int)response.StatusCode<500 && (int)response.StatusCode!=401 &&
                        (int)response.StatusCode!=408 && (int)response.StatusCode!=409)
                        throw new InsertRejected();
                    switch ((int)response.StatusCode) {
                        case 401:
                            if (candidateToken!=null) throw new Notice("Google не подтвердил новый доступ. Прежнее подключение сохранено.");
                            access=null; continue;
                        case 403:
                            if (path.Contains("/acl?")) throw new Notice("Google не разрешил просмотр доступа к этому календарю.");
                            if (path.StartsWith("users/me/calendarList?",StringComparison.Ordinal))
                                throw new Notice("Список календарей недоступен. Подключите Google заново и разрешите чтение списка календарей. Проверьте, что Google Calendar API включён.");
                            throw new Notice("Google отклонил запрос. Проверьте разрешения и включение Google Calendar API в проекте.");
                        case 404: case 410:
                            if (allowMissing) return null;
                            throw new Notice("Календарь или событие не найдено в Google. Обновите список календарей.");
                        case 409: throw new Notice("Событие с таким идентификатором уже существует. Обновите календарь.");
                        case 412: throw new Notice(path.Contains("/events") ? Conflict : CalendarConflict);
                        case 429: throw new Notice("Слишком много запросов. Попробуйте через минуту.");
                    }
                    Check(response.IsSuccessStatusCode,"Google не выполнил запрос. Обновите календарь и проверьте данные.");
                    if (method=="DELETE") return null;
                    var result=json.DeserializeObject(await response.Content.ReadAsStringAsync()) as Map;
                    Check(result!=null,"Google вернул неполные данные. Повторите запрос.");
                    return result;
                }
            }
        }
        throw new Notice(Reconnect);
    }

    static bool ReadOnly(Map item) {
        var guests = item.ContainsKey("attendees") ? item["attendees"] as object[] : null;
        string type = Str(item,"eventType");
        return (guests!=null && guests.Length>0) || Yes(item,"attendeesOmitted") || Yes(item,"locked") ||
            !Yes(Child(item,"organizer"),"self") || (type!="" && type!="default") || item.ContainsKey("recurrence");
    }
    // This capability never unlocks the generic drag, resize or delete operations.
    static bool CanEditMeeting(Map item,bool master=false) {
        if (master && (!(item.ContainsKey("recurrence") && item["recurrence"] is object[] && ((object[])item["recurrence"]).Length>0) ||
            Str(item,"recurringEventId")!="")) return false;
        var organizer=Child(item,"organizer");
        string type=Str(item,"eventType");
        if (!Yes(organizer,"self") || String.IsNullOrWhiteSpace(Str(organizer,"email")) ||
            Str(item,"etag")=="" || Str(item,"etag")=="*" || Str(item,"id")=="" ||
            Str(item,"status")=="cancelled" || Yes(item,"locked") || Yes(item,"attendeesOmitted") ||
            (type!="" && type!="default") || (!master && item.ContainsKey("recurrence")) || LinkedTask(item)!="") return false;
        var start=Child(item,"start");
        string key=Str(start,"date")!="" ? "date" : "dateTime";
        if (Str(start,key)=="" || Str(Child(item,"end"),key)=="") return false;
        if (!item.ContainsKey("attendees")) return true;
        var rows=item["attendees"] as object[];
        if (rows==null || rows.Length>GuestLimit) return false;
        var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (object row in rows) {
            string email=Str(row as Map,"email");
            if (String.IsNullOrWhiteSpace(email) || email!=email.Trim() || !seen.Add(email)) return false;
        }
        return true;
    }
    static void AddRecipients(Map item,HashSet<string> recipients) {
        if (!item.ContainsKey("attendees")) return;
        var host=Str(Child(item,"organizer"),"email");
        foreach (Map row in (object[])item["attendees"]) {
            string email=Str(row,"email");
            if (!Yes(row,"self") && !Yes(row,"organizer") && !SameAddress(email,host)) recipients.Add(email);
        }
    }
    static void CheckRecipients(Map ev,HashSet<string> recipients) {
        var guests=ev.ContainsKey("guests") ? ev["guests"] as object[] : null;
        Check(guests!=null && guests.Length==recipients.Count,Conflict);
        var remaining=new HashSet<string>(recipients,StringComparer.OrdinalIgnoreCase);
        foreach (object value in guests) Check(value is string && remaining.Remove((string)value),Conflict);
    }
    async Task<Map> ResolveCancellation(Map input) {
        var ev=Child(input,"event");
        string etag=Str(ev,"etag");
        Check(etag!="" && etag!="*" && CalendarId(input)!="",Conflict);
        string path=EventPath(Events(input),ev,false);
        await EventCalendar(input,true);
        var current=await Api("GET",path+"?fields="+Escape(Fields+",iCalUID"));
        Check(Str(current,"id")==Str(ev,"id") && Str(current,"etag")==etag,Conflict);
        Check(CanEditMeeting(current),"Нельзя отменить эту встречу. Проверьте права организатора и список гостей.");
        return current;
    }
    async Task CancelMeeting(Map input) {
        var ev=Child(input,"event");
        Check(Yes(ev,"cancelConfirmed"),"Подтвердите отмену встречи и отправку уведомлений.");
        var current=await ResolveCancellation(input);
        var recipients=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        AddRecipients(current,recipients);
        Check(recipients.Count>0,"В этой встрече нет гостей.");
        CheckRecipients(ev,recipients);
        await Api("DELETE",EventPath(Events(input),current,false)+"?sendUpdates=all",null,Str(current,"etag"));
    }
    // Only the instance chosen in the editor can identify the master. Never take a
    // master ID from an unverified draft. A non-expanded list includes exceptions.
    async Task<Map> SeriesPreview(Map input,bool following=false,FollowingPlan plan=null) {
        var current=await ResolveCancellation(input);
        string parent=Str(current,"recurringEventId"),uid=Str(current,"iCalUID");
        Check(parent!="" && parent!=Str(current,"id") && uid!="" && uid.Length<=1024,Conflict);
        string events=Events(input),path=EventPath(events,new Map{{"id",parent}},false);
        var master=await Api("GET",path+(following?"":"?fields="+Escape(Fields+",iCalUID")));
        Check(Str(master,"id")==parent && Str(master,"iCalUID")==uid && CanEditMeeting(master,true),Conflict);
        var recipients=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (following) {
            if (plan==null) plan=new FollowingPlan();
            await PrepareFollowing(plan,path,master,current);
        }
        AddRecipients(master,recipients);
        AddRecipients(current,recipients);
        var versions=new List<string>();
        var tokens=new HashSet<string>();
        string query=events+"?singleEvents=false&iCalUID="+Escape(uid)+(following?"&showDeleted=true":"")+"&maxResults=250&fields="+
            Escape("nextPageToken,items(id,etag,iCalUID,recurringEventId,originalStartTime,status,organizer(email,self),attendees(email,self,organizer),attendeesOmitted,locked,eventType,recurrence,start,end,extendedProperties(private))");
        string page="";
        do {
            Check(tokens.Add(page),Conflict);
            var listed=await Api("GET",query+(page==""?"":"&pageToken="+Escape(page)));
            var rows=listed.ContainsKey("items") ? listed["items"] as object[] : null;
            if (rows!=null) foreach (Map row in rows) {
                if (following && Str(row,"recurringEventId")==parent) {
                    if (OriginalStart(row,plan.Day)<plan.Boundary) continue;
                    if (Str(row,"status")=="cancelled") {
                        plan.Cancelled++;
                        versions.Add("cancelled:"+Str(row,"id")+"="+Str(row,"etag"));
                        continue;
                    }
                }
                if (Str(row,"status")=="cancelled") continue;
                if (Str(row,"id")==parent) { Check(Str(row,"etag")==Str(master,"etag"),Conflict);continue; }
                if (Str(row,"recurringEventId")!=parent) continue;
                Check(Str(row,"iCalUID")==uid && CanEditMeeting(row),"Невозможно проверить все изменённые встречи серии. Откройте серию в Google.");
                AddRecipients(row,recipients);
                versions.Add(Str(row,"id")+"="+Str(row,"etag"));
            }
            page=Str(listed,"nextPageToken");
        } while (page!="");
        versions.Sort(StringComparer.Ordinal);
        string stamp;
        using (var hash=SHA256.Create())
            stamp=Base64Url(hash.ComputeHash(Encoding.UTF8.GetBytes(json.Serialize(versions))));
        var compact=Compact(following?plan.Future:master);
        compact["canEditMeeting"]=compact["canRemind"]=true;
        var preview=new Map{{"id",parent},{"etag",Str(master,"etag")},{"versions",stamp},{"exceptions",versions.Count},
            {"guests",new List<string>(recipients)},{"event",compact}};
        if (following) {
            preview["first"]=plan.First;
            preview["boundary"]=plan.Boundary.UtcDateTime.ToString(plan.Day?"yyyy-MM-dd":"yyyy-MM-dd'T'HH:mm:ss'Z'",Culture);
            preview["exceptions"]=versions.Count-plan.Cancelled;
            preview["cancelled"]=plan.Cancelled;
            preview["newMeet"]=plan.NewMeet;
        }
        return preview;
    }
    static void CheckSeriesVersion(Map expected,Map fresh) {
        foreach (string key in new[]{"id","etag","versions"})
            Check(Str(expected,key)!="" && Str(expected,key)==Str(fresh,key),Conflict);
    }
    async Task CancelSeries(Map input) {
        var ev=Child(input,"event");
        Check(!ev.ContainsKey("followingConfirmed") && Str(Child(ev,"series"),"boundary")=="",Conflict);
        Check(Yes(ev,"cancelConfirmed") && Yes(ev,"seriesConfirmed"),"Подтвердите отмену всей серии.");
        var preview=await SeriesPreview(input);
        CheckSeriesVersion(Child(ev,"series"),preview);
        CheckRecipients(ev,new HashSet<string>((List<string>)preview["guests"],StringComparer.OrdinalIgnoreCase));
        await Api("DELETE",EventPath(Events(input),preview,false)+"?sendUpdates=all",null,Str(preview,"etag"));
    }
    async Task<Map> WriteSeries(Map input) {
        Map ev=Child(input,"event"),changes=Child(input,"changes");
        Check(!ev.ContainsKey("followingConfirmed") && Str(Child(ev,"series"),"boundary")=="",Conflict);
        Check(Yes(ev,"seriesConfirmed") && Yes(changes,"meetingUpdate"),"Подтвердите изменение всей серии.");
        var preview=await SeriesPreview(input);
        CheckSeriesVersion(Child(ev,"series"),preview);
        Check(Str(changes,"id")==Str(preview,"id") && Str(changes,"etag")==Str(preview,"etag"),Conflict);
        var guests=new HashSet<string>((List<string>)preview["guests"],StringComparer.OrdinalIgnoreCase);
        CheckRecipients(ev,guests);
        return await Write(Events(input),changes,false,false,true,guests.Count>0);
    }

    static string CalendarId(Map input) {
        string id=Str(input,"calendarId");
        Check(id.Length>0 && id.Length<=1024 && id!="." && id!=".." && !Regex.IsMatch(id,@"[\s\p{Cc}/\\]"),
              "Выберите корректный календарь Google.");
        return id;
    }
    static string Events(Map input) {
        string id=input.ContainsKey("calendarId") ? CalendarId(input) : "primary";
        return "calendars/"+Escape(id)+"/events";
    }
    async Task<string> PrimaryId(string candidateToken=null) {
        var entry=await Api("GET","users/me/calendarList/primary?fields=id,primary,accessRole",null,null,false,candidateToken);
        Check(Yes(entry,"primary") && Str(entry,"id")!="" && Str(entry,"accessRole")=="owner",
            "Не удалось подтвердить основной календарь этого аккаунта Google.");
        return Str(entry,"id");
    }
    static string CalendarName(Map item) {
        string name=Str(item,"summaryOverride");
        if (String.IsNullOrWhiteSpace(name)) name=Str(item,"summary");
        return String.IsNullOrWhiteSpace(name) ? Str(item,"id") : name;
    }
    // The owner access role also includes managers of someone else's calendars.
    // Only the primary ID and secondaries with a matching data owner belong to this account.
    static bool OwnSecondary(Map item,string primary) {
        string id=Str(item,"id");
        return !Yes(item,"primary") && primary!="" && id!="primary" &&
            !String.Equals(id,primary,StringComparison.OrdinalIgnoreCase) &&
            id.EndsWith("@group.calendar.google.com",StringComparison.OrdinalIgnoreCase) &&
            String.Equals(Str(item,"dataOwner"),primary,StringComparison.OrdinalIgnoreCase);
    }
    static bool Writer(string role) {
        return role=="writer" || role=="writerWithoutPrivateAccess";
    }
    bool CanWrite(string role) {
        return role=="owner" || (Writer(role) && canWriteOthers);
    }
    bool CanRead(string role) {
        return role=="owner" || ((Writer(role) || role=="reader") && canReadOthers);
    }
    static bool OtherCalendar(Map item,string primary) {
        return !Yes(item,"primary") && !SameAddress(Str(item,"id"),primary) &&
            !SameAddress(Str(item,"dataOwner"),primary);
    }
    static bool CanUnsubscribe(Map item,string primary) {
        string role=Str(item,"accessRole");
        return primary!="" && Str(item,"id")!="primary" && OtherCalendar(item,primary) &&
            (role=="reader" || role=="freeBusyReader" || Writer(role) || (role=="owner" && Str(item,"dataOwner")!=""));
    }
    Map CalendarRow(Map item,string primary) {
        string color=Str(item,"backgroundColor");
        string role=Str(item,"accessRole");
        bool own=role=="owner" && OwnSecondary(item,primary);
        bool other=OtherCalendar(item,primary);
        return new Map {
            {"id",Str(item,"id")},{"name",CalendarName(item)},{"primary",Yes(item,"primary")},
            {"other",other},{"accessRole",role},{"hidden",Yes(item,"hidden")},{"canUnsubscribe",CanUnsubscribe(item,primary)},
            {"canSync",CanRead(role) && (!other || canReadOthers)},{"canWrite",CanWrite(role) && (!other || canWriteOthers)},
            {"color",Regex.IsMatch(color,@"\A#[a-fA-F0-9]{6}\z") ? color : ""},
            {"summary",Str(item,"summary")},{"summaryOverride",Str(item,"summaryOverride")},
            {"description",Str(item,"description")},{"location",Str(item,"location")},{"timeZone",Str(item,"timeZone")},
            {"selected",Yes(item,"selected")},{"etag",Str(item,"etag")},
            {"defaultReminders",item.ContainsKey("defaultReminders") ? item["defaultReminders"] : new object[0]},
            {"canDelete",own},{"canEditShared",own || (role=="owner" && Yes(item,"primary") && Str(item,"id")==primary)}
        };
    }
    async Task<List<Map>> Calendars() {
        string query="users/me/calendarList?showHidden=true&showDeleted=false&maxResults=250&fields="
            + Escape("nextPageToken,items("+EntryFields+")");
        var calendars=new List<Map>();
        string token="",primary="";
        do {
            var result=await Api("GET",query+(token=="" ? "" : "&pageToken="+Escape(token)));
            object[] items=result.ContainsKey("items") ? result["items"] as object[] : null;
            if (items!=null) foreach (Map item in items) {
                if (Str(item,"id")=="" || Yes(item,"deleted") || Str(item,"accessRole")=="none") continue;
                if (Yes(item,"primary")) primary=Str(item,"id");
                calendars.Add(item);
            }
            token=Str(result,"nextPageToken");
        } while (token!="");
        if (primary=="") primary=await PrimaryId();
        return calendars.ConvertAll(item=>CalendarRow(item,primary));
    }
    async Task<Map> ListEntry(string id) {
        var entry=await Api("GET","users/me/calendarList/"+Escape(id)+"?fields="+Escape(EntryFields));
        Check((Str(entry,"id")==id || (id=="primary" && Yes(entry,"primary"))) && !Yes(entry,"deleted"),CalendarConflict);
        return entry;
    }
    async Task<Map> EventCalendar(Map input,bool write) {
        // Check the live list, not the role cached by a previous UI refresh.
        var entry=await ListEntry(input.ContainsKey("calendarId") ? CalendarId(input) : "primary");
        string role=Str(entry,"accessRole");
        Check(CanRead(role),"Для этого календаря недоступен просмотр событий. Проверьте права в Google.");
        if (write) Check(CanWrite(role),"Этот календарь доступен только для просмотра.");
        if (role=="owner" && !Yes(entry,"primary") && !(write ? canWriteOthers : canReadOthers))
            Check(!OtherCalendar(entry,await PrimaryId()),"Подтвердите доступ к событиям других календарей.");
        return entry;
    }
    async Task<Map> ManagedEntry(string id) {
        var entry=await ListEntry(id);
        Check(Str(entry,"accessRole")=="owner","У вас нет прав на управление этим календарём.");
        return entry;
    }
    async Task Unsubscribe(Map input) {
        string id=CalendarId(input),tag=Str(input,"etag"),name=Str(input,"confirmName").Trim();
        Check(Yes(input,"confirmed") && name!="" && id!="primary" && tag!="" && tag!="*",
            "Подтвердите отписку от календаря.");
        var entry=await ListEntry(id);
        Check(Str(entry,"etag")==tag && CalendarName(entry).Trim()==name,CalendarConflict);
        Check(CanUnsubscribe(entry,await PrimaryId()),"Отписаться можно только от чужого календаря.");
        // Delete the subscribing user's list entry only, never the underlying calendar.
        await Api("DELETE","users/me/calendarList/"+Escape(id),null,tag);
    }
    static bool SameAddress(string a,string b) {
        return a!="" && b!="" && String.Equals(a,b,StringComparison.OrdinalIgnoreCase);
    }
    static bool ProtectedAddress(string address,string me,string calendar,string owner) {
        return SameAddress(address,me) || SameAddress(address,calendar) || SameAddress(address,owner)
            || address.EndsWith("@families.google.com",StringComparison.OrdinalIgnoreCase);
    }
    async Task CalendarAccess(Map input,Map output) {
        string id=CalendarId(input);
        var entry=await ListEntry(id);
        Check(Str(entry,"accessRole")=="owner" || Str(entry,"accessRole")=="writer",
            "Google не разрешил просмотр доступа к этому календарю.");
        string me=Yes(entry,"primary") ? id : await PrimaryId();
        string owner=Yes(entry,"primary") ? me : Str(entry,"dataOwner");
        output["dataOwner"]=owner;
        output["editable"]=canShare && Str(entry,"accessRole")=="owner" && (Yes(entry,"primary") || OwnSecondary(entry,me));
        output["rules"]=await AccessRules(id,me,owner);
    }
    // The public scope has no recipient. Google can still populate scope.value
    // with an internal marker. Use the same representation for ACL list and get.
    static string AclRecipient(Map scope) {
        return Str(scope,"type")=="default" ? "" : Str(scope,"value");
    }
    async Task<List<Map>> AccessRules(string id,string me,string owner) {
        string query="calendars/"+Escape(id)+"/acl?showDeleted=false&maxResults=250&fields="
            + Escape("nextPageToken,items(id,etag,role,scope(type,value))");
        var rules=new List<Map>();
        string token="";
        do {
            var result=await Api("GET",query+(token=="" ? "" : "&pageToken="+Escape(token)));
            object[] items=result.ContainsKey("items") ? result["items"] as object[] : null;
            if (items!=null) foreach(Map item in items) {
                string role=Str(item,"role");
                if (role=="" || role=="none") continue;
                var scope=Child(item,"scope");
                string type=Str(scope,"type"),value=AclRecipient(scope);
                bool self=type=="user" && SameAddress(value,me);
                string ruleId=Str(item,"id"),tag=Str(item,"etag");
                bool locked=ProtectedAddress(value,me,id,owner) || ruleId=="" || tag=="" || tag=="*"
                    || (type!="default" && (value=="" || (type!="user" && type!="group" && type!="domain")));
                rules.Add(new Map{{"id",ruleId},{"etag",tag},{"type",type},{"value",value},
                    {"role",role},{"self",self},{"locked",locked}});
            }
            token=Str(result,"nextPageToken");
        } while (token!="");
        return rules;
    }
    static bool SharingRole(string role) {
        return role=="freeBusyReader" || role=="reader" || role=="writerWithoutPrivateAccess" || role=="writer" || role=="owner";
    }
    static bool SharingEmail(string value) {
        if (value.Length>254 || value.IndexOf('@')>64 || value.Contains("..") || value.StartsWith(".") || value.Contains(".@"))
            return false;
        return Regex.IsMatch(value,@"\A[A-Za-z0-9.!#$%&'*+/=?^_{}|~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+\z");
    }
    async Task ChangeAccess(Map input) {
        string id=CalendarId(input),action=Str(input,"action"),role=Str(input,"newRole");
        var rule=Child(input,"rule");
        bool add=action=="add",remove=action=="remove";
        Check(Yes(input,"confirmed") && rule!=null && (add || remove || action=="change"),
            "Подтвердите изменение доступа к календарю.");
        Check(input.ContainsKey("notify") && input["notify"] is bool,"Выберите, нужно ли уведомлять пользователя.");
        string value=AclRecipient(rule),type=Str(rule,"type");
        bool everyone=type=="default";
        if (remove) Check(role=="" && !Yes(input,"notify"),"Проверьте параметры удаления доступа.");
        else if (everyone) {
            Check(Yes(input,"publicConfirmed") && !Yes(input,"notify") && Str(rule,"value")=="" &&
                (role=="freeBusyReader" || role=="reader"),"Подтвердите уровень публичного доступа к календарю.");
        } else {
            Check((type=="user" || type=="group") && SharingRole(role) && !Yes(input,"publicConfirmed"),
                "Выберите получателя и допустимый уровень доступа.");
            if (add) Check(SharingEmail(value),"Введите один адрес электронной почты.");
        }
        if (add) Check(Str(rule,"id")=="" && Str(rule,"etag")=="" && Str(rule,"role")=="",AclConflict);

        // A delegated ACL owner is not necessarily the data owner. Never trust a client-side lock.
        var entry=await ManagedEntry(id);
        string me=await PrimaryId();
        Check((Yes(entry,"primary") && id==me) || OwnSecondary(entry,me),
            "Изменять доступ в «Ритме» может только владелец календаря.");
        Check(!ProtectedAddress(value,me,id,me),"Нельзя изменить доступ владельца, самого календаря или семейной группы.");
        string path="calendars/"+Escape(id)+"/acl";
        string options="?sendNotifications="+(Yes(input,"notify") ? "true" : "false")+"&fields=id,role";
        var target=new Map{{"type",type}};
        if (!everyone) target["value"]=value;
        var grant=new Map{{"scope",target},{"role",role}};
        if (add) {
            // Google has no conditional INSERT. Check the full current ACL first, including groups.
            var rules=await AccessRules(id,me,me);
            if (everyone) Check(!rules.Exists(r=>Str(r,"type")=="default"),AclConflict);
            else Check(!rules.Exists(r=>SameAddress(Str(r,"value"),value)),
                    "У этого адреса уже есть доступ. Обновите список и измените существующее правило.");
            await Api("POST",path+options,grant);
            return;
        }

        // Read the exact rule again; ETag protects the remaining gap before the write.
        string ruleId=Str(rule,"id"),tag=Str(rule,"etag");
        Check(ruleId.Length>0 && ruleId.Length<=1024 && ruleId!="." && ruleId!=".." &&
            !Regex.IsMatch(ruleId,@"[\p{Cc}/\\]") && tag!="" && tag!="*",AclConflict);
        path+="/"+Escape(ruleId);
        var current=await Api("GET",path+"?fields="+Escape("id,etag,role,scope(type,value)"),null,null,true);
        var scope=Child(current,"scope");
        Check(current!=null && Str(current,"id")==ruleId && Str(current,"etag")==tag &&
            Str(current,"role")==Str(rule,"role") && Str(current,"role")!="" && Str(current,"role")!="none" &&
            Str(scope,"type")==type && AclRecipient(scope)==value &&
            (type=="default" || (value!="" && (type=="user" || type=="group" || type=="domain"))),AclConflict);
        if (remove) await Api("DELETE",path,null,tag);
        else {
            Check(role!=Str(current,"role"),"Уже выбран этот уровень доступа.");
            await Api("PUT",path+options,grant,tag);
        }
    }
    static List<Map> ReminderChanges(object raw) {
        var entries=raw as object[];
        Check(entries!=null && entries.Length<=5,"Допускается до пяти напоминаний.");
        var result=new List<Map>();
        foreach(object entry in entries) {
            var item=entry as Map;
            string method=Str(item,"method");
            Check((method=="email" || method=="popup") && item.ContainsKey("minutes") && item["minutes"] is int,
                "Выберите тип напоминания и укажите целое число минут.");
            int minutes=(int)item["minutes"];
            Check(minutes>=0 && minutes<=40320,"Срок напоминания должен быть от 0 до 40320 минут.");
            result.Add(new Map{{"method",method},{"minutes",minutes}});
        }
        return result;
    }
    static void BuildCalendarChanges(Map changes,Map shared,Map personal) {
        Check(changes!=null && changes.Count>0,"Нет изменений для сохранения.");
        foreach(var pair in changes) {
            string key=pair.Key;
            string value=Str(changes,key).Trim();
            if (key!="selected" && key!="hidden" && key!="defaultReminders")
                Check(pair.Value is string && !value.Contains("\0"),"Проверьте поля календаря.");
            switch(key) {
                case "summary":
                    Check(value.Length>0 && value.Length<=255,"Введите название до 255 символов.");
                    shared[key]=value;
                    break;
                case "description": case "location":
                    Check(value.Length<=(key=="description" ? 4000 : 512),"Сократите описание или место.");
                    shared[key]=value;
                    break;
                case "timeZone":
                    Check(value.Length<=128 && Regex.IsMatch(value,@"\A[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)*\z"),
                        "Укажите часовой пояс, например Europe/Moscow.");
                    shared[key]=value;
                    break;
                case "summaryOverride":
                    Check(value.Length<=255,"Введите личное название до 255 символов.");
                    personal[key]=value=="" ? null : value;
                    break;
                case "color":
                    Check(Regex.IsMatch(value,@"\A#[0-9a-fA-F]{6}\z"),"Проверьте цвет календаря.");
                    personal["backgroundColor"]=value;
                    break;
                case "selected": case "hidden":
                    Check(pair.Value is bool,"Проверьте видимость календаря.");
                    personal[key]=pair.Value;
                    break;
                case "defaultReminders":
                    personal[key]=ReminderChanges(pair.Value);
                    break;
                default: throw new Notice("Неизвестный параметр календаря.");
            }
        }
    }
    async Task<string> CreateCalendar(Map changes) {
        var shared=new Map();
        var personal=new Map();
        BuildCalendarChanges(changes,shared,personal);
        Check(personal.Count==0 && shared.ContainsKey("summary"),"Проверьте название и параметры нового календаря.");
        var created=await Api("POST","calendars?fields=id",shared);
        return CalendarId(new Map{{"calendarId",Str(created,"id")}});
    }
    async Task ChangeCalendar(Map input,bool remove) {
        string id=CalendarId(input),tag=Str(input,"etag");
        Check(id!="primary" && tag!="" && tag!="*",CalendarConflict);
        var shared=new Map();
        var personal=new Map();
        if (!remove) BuildCalendarChanges(Child(input,"changes"),shared,personal);
        string listPath="users/me/calendarList/"+Escape(id);
        var entry=await ListEntry(id);
        Check(Str(entry,"etag")==tag,CalendarConflict);
        if (personal.ContainsKey("hidden") || personal.ContainsKey("selected")) {
            bool hidden=personal.ContainsKey("hidden") ? Yes(personal,"hidden") : Yes(entry,"hidden");
            bool selected=personal.ContainsKey("selected") ? Yes(personal,"selected") : Yes(entry,"selected");
            Check(!hidden || !selected,"Скрытый календарь нельзя одновременно показывать в Google.");
            Check(!Yes(entry,"primary") || !hidden,"Основной календарь нельзя скрыть из списка.");
        }
        string path="calendars/"+Escape(id),calendarTag="";
        if (remove || shared.Count>0) {
            Check(Str(entry,"accessRole")=="owner","Общие настройки может менять только владелец календаря.");
            string primary=await PrimaryId();
            bool main=Yes(entry,"primary") && id==primary;
            Check((!remove && main) || OwnSecondary(entry,primary),remove
                ? "Удалить можно только свой дополнительный календарь Google."
                : "Общие настройки может менять только владелец календаря.");
            if (remove) Check(Str(input,"confirmName").Trim()==CalendarName(entry).Trim() && Str(input,"confirmName").Trim()!="",
                "Для удаления введите название календаря.");
            // CalendarListEntry.etag need not change with the underlying calendar.
            // Compare the caller's snapshot, then use the calendar's own etag for If-Match.
            var expected=Child(input,"expected");
            var current=await Api("GET",path+"?fields="+Escape(SharedFields));
            calendarTag=Str(current,"etag");
            Check(Str(current,"id")==id && calendarTag!="" && calendarTag!="*" && (main || OwnSecondary(current,primary)),CalendarConflict);
            foreach(string field in new[]{"summary","description","location","timeZone"})
                Check(expected!=null && expected.ContainsKey(field) && expected[field] is string &&
                    Str(expected,field)==Str(current,field),CalendarConflict);
        }
        if (remove) {
            await Api("DELETE",path,null,calendarTag);
            return;
        }
        // These are two Google resources. Check both versions before the first write.
        if (personal.Count>0)
            await Api("PATCH",listPath+"?colorRgbFormat=true&fields=id,etag",personal,tag);
        if (shared.Count>0) {
            try { await Api("PATCH",path+"?fields=id,etag",shared,calendarTag); }
            catch {
                if (personal.Count==0) throw;
                throw new Notice("Личные настройки сохранены. Изменение общих настроек не подтверждено. Обновите календари и проверьте результат.");
            }
        }
    }
    static string EventPath(string events,Map ev,bool create) {
        string id=Str(ev,"id");
        Check(Regex.IsMatch(id,create ? @"\A[a-f0-9]{32}\z" : @"\A[A-Za-z0-9_-]{1,1024}\z"),"Некорректный идентификатор события.");
        return create ? events : events+"/"+Escape(id);
    }
    async Task<Map> Get(string events,Map ev) {
        var item=await Api("GET",EventPath(events,ev,false)+"?maxAttendees="+GuestLimit+"&fields="+Escape(Fields),null,null,true);
        if (item==null || Str(item,"status")=="cancelled") return null;
        Check(Str(item,"id")==Str(ev,"id") && Child(item,"start")!=null && Child(item,"end")!=null && Str(item,"etag")!="",
            "Google вернул неполные данные события. Повторите запрос.");
        return Compact(item);
    }
    static string SafeLink(string text) {
        Uri url;
        if (text.Length>8192 || !text.StartsWith("https://",StringComparison.OrdinalIgnoreCase)
            || Regex.IsMatch(text,@"[\s\p{Cc}\\]") || !Uri.TryCreate(text,UriKind.Absolute,out url)
            || url.Scheme!=Uri.UriSchemeHttps || url.Host=="" || url.UserInfo!="" || !url.IsWellFormedOriginalString()) return "";
        return text;
    }
    static string MeetingLink(Map item,Map conference) {
        string url=SafeLink(Str(item,"hangoutLink"));
        if (url!="") return url;
        if (conference!=null && conference.ContainsKey("entryPoints") && conference["entryPoints"] is object[]) {
            foreach (object entry in (object[])conference["entryPoints"]) {
                var point=entry as Map;
                if (Str(point,"entryPointType")!="video") continue;
                url=SafeLink(Str(point,"uri"));
                if (url!="") return url;
            }
        }
        return SafeLink(Str(item,"location").Trim());
    }
    // Google descriptions can contain rich text. Return text for textContent or a textarea only.
    static string DescriptionText(string html) {
        if (html=="") return "";
        var plain=Regex.Replace(html,@"<\s*(?:br\b|/(?:p|div|li|tr|h[1-6])\b)[^<>]*>", "\n",
            RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
        plain=Regex.Replace(plain,@"</?[A-Za-z!][^<>]*>","");
        return HttpUtility.HtmlDecode(plain).TrimEnd('\r','\n');
    }
    // Explicit projection: no raw API objects, extended properties, conference passwords or signatures in WebView.
    static Map DetailFields(Map item,params string[] keys) {
        var result=new Map();
        if (item==null) return result;
        foreach (var key in keys) {
            object value;
            if (!item.TryGetValue(key,out value)) continue;
            if (value is bool || value is int) result[key]=value;
            if (!(value is string)) continue;
            var text=(string)value;
            if (key=="uri" || key=="url" || key=="fileUrl" || key=="htmlLink" || key=="hangoutLink")
                text=SafeLink(text);
            if (text!="") result[key]=text;
        }
        return result;
    }
    static void DetailList(Map src,Map dest,string key,int limit,params string[] fields) {
        object values;
        if (!src.TryGetValue(key,out values) || !(values is object[])) return;
        var items=new List<Map>();
        foreach (object value in (object[])values) {
            if (items.Count>=limit) {
                if (key=="attendees") dest["attendeesOmitted"]=true;
                break;
            }
            if (value is Map) items.Add(DetailFields((Map)value,fields));
        }
        if (items.Count>0) dest[key]=items;
    }
    static Map EventDetails(Map item) {
        var result=DetailFields(item,"location","htmlLink","hangoutLink","recurringEventId","endTimeUnspecified",
            "status","eventType","visibility","transparency","colorId","created","updated","attendeesOmitted",
            "guestsCanInviteOthers","guestsCanModify","guestsCanSeeOtherGuests");
        foreach (string key in new[]{"organizer","creator"})
            if (Child(item,key)!=null) result[key]=DetailFields(Child(item,key),"displayName","email","self");
        foreach (string key in new[]{"start","end","originalStartTime"})
            if (Child(item,key)!=null) result[key]=DetailFields(Child(item,key),"date","dateTime","timeZone");
        if (item.ContainsKey("recurrence") && item["recurrence"] is object[]) {
            var recurrence=new List<string>();
            foreach (object line in (object[])item["recurrence"])
                if (line is string) recurrence.Add((string)line);
            result["recurrence"]=recurrence;
        }
        DetailList(item,result,"attendees",GuestLimit,"displayName","email","responseStatus","self","optional","organizer","resource","comment","additionalGuests");
        DetailList(item,result,"attachments",25,"fileUrl","title","mimeType");
        if (Child(item,"source")!=null) result["source"]=DetailFields(Child(item,"source"),"title","url");
        var reminders=Child(item,"reminders");
        if (reminders!=null) {
            var details=DetailFields(reminders,"useDefault");
            DetailList(reminders,details,"overrides",5,"method","minutes");
            result["reminders"]=details;
        }
        var conference=Child(item,"conferenceData");
        if (conference!=null) {
            var details=new Map();
            if (Child(conference,"conferenceSolution")!=null)
                details["conferenceSolution"]=DetailFields(Child(conference,"conferenceSolution"),"name");
            DetailList(conference,details,"entryPoints",32,"entryPointType","uri","label");
            result["conferenceData"]=details;
        }
        var where=Child(item,"workingLocationProperties");
        if (where!=null) {
            var details=DetailFields(where,"type");
            foreach(string k in new[]{"customLocation","officeLocation"})
                if (Child(where,k)!=null) details[k]=DetailFields(Child(where,k),"label");
            result["workingLocationProperties"]=details;
        }
        foreach (string k in new[]{"focusTimeProperties","outOfOfficeProperties"})
            if (Child(item,k)!=null) result[k]=DetailFields(Child(item,k),"autoDeclineMode","chatStatus","declineMessage");
        if (Child(item,"birthdayProperties")!=null)
            result["birthdayProperties"]=DetailFields(Child(item,"birthdayProperties"),"type","customTypeName");
        return result;
    }
    static Map Compact(Map item) {
        Map start = Child(item,"start"), end = Child(item,"end");
        bool day = Str(start,"date")!="";
        string key = day ? "date" : "dateTime";
        var conference=Child(item,"conferenceData");
        string status=Str(Child(Child(conference,"createRequest"),"status"),"statusCode");
        if (status!="pending" && status!="success" && status!="failure") status="";
        var details=EventDetails(item);
        string description=Str(item,"description");
        if (Regex.IsMatch(description,@"</?[A-Za-z!][^<>]*>")) details["richDescription"]=true;
        return new Map {
            {"id",Str(item,"id")},{"title",Str(item,"summary")},{"etag",Str(item,"etag")},
            {"ritmTaskId",LinkedTask(item)},{"details",details},
            {"canEditMeeting",CanEditMeeting(item)},{"canRemind",CanRemind(item)},
            {"meetingUrl",MeetingLink(item,conference)},{"meetStatus",status},
            {"invitationText",DescriptionText(description)},
            {"allDay",day},{"start",Str(start,key)},{"end",Str(end,key)},{"readOnly",ReadOnly(item)}
        };
    }
    static DateTimeOffset Stamp(string text,bool dateOnly) {
        DateTimeOffset parsed;
        string pattern = dateOnly ? @"^\d{4}-\d\d-\d\d$" : @"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,7})?(Z|[+-]\d\d:\d\d)$";
        if (!Regex.IsMatch(text,pattern) || !DateTimeOffset.TryParse(text,Culture,DateTimeStyles.AssumeUniversal,out parsed))
            throw new Notice("Проверьте формат даты и времени события.");
        return parsed;
    }
    async Task<List<Map>> Read(Map input) {
        string from = Str(input,"from"), to = Str(input,"to");
        var span = Stamp(to,false) - Stamp(from,false);
        Check(span.TotalDays>0 && span.TotalDays<=370,"Проверьте диапазон дат.");
        // Smaller pages keep large guest lists inside the per-response limit.
        bool titles=Yes(input,"titlesOnly");
        string fields=titles ? "id,summary,start,end,status,extendedProperties(private)" : Fields;
        string query = Events(input)+"?singleEvents=true&showDeleted=false&orderBy=startTime&maxResults="+(titles?"500":"50")+"&maxAttendees="+GuestLimit+"&timeMin=" + Escape(from)
            + "&timeMax=" + Escape(to) + "&fields=" + Escape("accessRole,nextPageToken,items("+fields+")");
        var events = new List<Map>();
        string token = "";
        do {
            var result = await Api("GET",query + (token=="" ? "" : "&pageToken="+Escape(token)));
            string role=Str(result,"accessRole");
            Check(CanRead(role),"Проверьте доступ к событиям этого календаря в Google.");
            object[] items = result.ContainsKey("items") ? result["items"] as object[] : null;
            if (items!=null) foreach (Map item in items) {
                if (Str(item,"status")=="cancelled" || Child(item,"start")==null || Child(item,"end")==null) continue;
                var ev=Compact(item);
                if (titles) {
                    ev.Remove("details");ev.Remove("invitationText");ev.Remove("meetingUrl");ev.Remove("meetStatus");ev.Remove("etag");
                }
                if (titles || !CanWrite(role)) {
                    ev["readOnly"]=true;
                    ev["canEditMeeting"]=ev["canRemind"]=false;
                }
                events.Add(ev);
            }
            token = Str(result,"nextPageToken");
        } while (token!="");
        return events;
    }
    static bool AddGuests(Map ev,Map data) {
        if (!ev.ContainsKey("guests")) return false;
        var guests=ev["guests"] as object[];
        Check(guests!=null,"Проверьте список гостей.");
        if (guests.Length==0) return false;
        Check(Yes(ev,"inviteConfirmed"),"Подтвердите отправку приглашений гостям.");
        var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var attendees=new List<Map>();
        foreach (object entry in guests) {
            string email=(entry as string ?? "").Trim();
            Check(SharingEmail(email),"Проверьте адреса электронной почты гостей.");
            if (seen.Add(email)) attendees.Add(new Map{{"email",email}});
        }
        data["attendees"]=attendees;
        data["guestsCanInviteOthers"]=false;
        data["guestsCanSeeOtherGuests"]=false;
        return true;
    }
    static string LinkedTask(Map item) {
        return Str(Child(Child(item,"extendedProperties"),"private"),"ritmTaskId");
    }
    // PATCH replaces the entire array. Keep Google's attendee objects (including RSVP,
    // comments, resources and optional flags), and accept only email addresses from the UI.
    static bool MeetingGuests(Map original,Map ev,Map data) {
        var desired=ev.ContainsKey("guests") ? ev["guests"] as object[] : null;
        Check(desired!=null && desired.Length<=GuestLimit,"Проверьте список гостей. Максимум 200 участников.");
        var pending=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (object value in desired) {
            string email=value as string;
            Check(!String.IsNullOrWhiteSpace(email) && pending.Add(email.Trim()),"Проверьте адреса и повторы в списке гостей.");
        }
        string organizer=Str(Child(original,"organizer"),"email");
        Check(!pending.Contains(organizer),"Организатора нельзя добавить как гостя.");
        var result=new List<Map>();
        bool removed=false,hasGuests=desired.Length>0;
        if (original.ContainsKey("attendees")) foreach (Map row in (object[])original["attendees"]) {
            string email=Str(row,"email");
            if (Yes(row,"self") || Yes(row,"organizer") || SameAddress(email,organizer)) {
                Check(!pending.Contains(email),"Организатор уже участвует во встрече.");
            } else {
                hasGuests=true;
                if (!pending.Remove(email)) { removed=true;continue; }
            }
            result.Add(row);
        }
        if (removed || pending.Count>0) {
            foreach (string value in desired) {
                string email=value.Trim();
                if (!pending.Contains(email)) continue;
                Check(SharingEmail(email),"Проверьте адреса электронной почты гостей.");
                result.Add(new Map{{"email",email}});
            }
            Check(result.Count<=GuestLimit,"Во встрече может быть до 200 участников вместе с организатором.");
            data["attendees"]=result;
        }
        return hasGuests;
    }
    async Task<Map> Write(string events,Map ev,bool create,bool remove,bool master=false,bool seriesGuests=false) {
        string id = Str(ev,"id"), etag = Str(ev,"etag");
        string path = EventPath(events,ev,create);
        string taskId=Str(ev,"ritmTaskId");
        bool meeting=Yes(ev,"meetingUpdate");
        Map original=null;
        if (meeting) Check(!create && !remove && !ev.ContainsKey("ritmTaskId") && !Yes(ev,"meet") &&
            !ev.ContainsKey("organizer") && !ev.ContainsKey("attendees"),"Проверьте параметры изменения встречи.");
        if (ev.ContainsKey("ritmTaskId"))
            Check(Regex.IsMatch(taskId,@"\A[a-zA-Z0-9_-]{1,255}\z"),"Некорректный идентификатор связанной задачи.");
        if (!create) {
            Check(meeting || (!Yes(ev,"meet") && (!ev.ContainsKey("guests") || (ev["guests"] is object[] && ((object[])ev["guests"]).Length==0))),
                "Чтобы изменить список гостей, откройте карточку встречи.");
            Check(etag!="" && etag!="*",Conflict);
            // Fetch the complete list, without maxAttendees, before replacing any attendees.
            original = await Api("GET",path+(meeting ? "?fields="+Escape(Fields) : "?maxAttendees=1&fields="+Escape(WriteCheckFields)));
            Check(Str(original,"id")==id && etag==Str(original,"etag") && Str(original,"status")!="cancelled",Conflict);
            Check(meeting ? CanEditMeeting(original,master) : !ReadOnly(original),"Это событие доступно только для просмотра.");
            if (taskId!="") Check(LinkedTask(original)==taskId,"Связь задачи с событием Google изменилась. Обновите календарь.");
            if (remove) return await Api("DELETE",path+"?sendUpdates=none",null,etag);
        }
        bool invite,meet;
        var data=WriteData(ev,original,create,meeting,seriesGuests,out invite,out meet);
        if (data.Count==0) return Compact(original);
        string options="?sendUpdates="+(invite?"all":"none")+((meet || !create)?"&conferenceDataVersion=1":"");
        var updated = await Api(create ? "POST" : "PATCH",path+options+"&maxAttendees="+GuestLimit+"&fields="+Escape(Fields),data,create ? null : etag);
        var result=Compact(updated);
        if (create && invite) result["readOnly"]=true;
        return result;
    }
    static Map WriteData(Map ev,Map original,bool create,bool meeting,bool seriesGuests,out bool invite,out bool meet) {
        string id=Str(ev,"id"),taskId=Str(ev,"ritmTaskId");
        string title = Str(ev,"title").Trim(), start = Str(ev,"start"), end = Str(ev,"end");
        bool day = Yes(ev,"allDay");
        var data=new Map();
        if (!meeting || (Yes(ev,"titleChanged") && title!=Str(original,"summary"))) {
            Check(title.Length>0 && title.Length<=1024,"Укажите название события длиной до 1024 символов.");
            data["summary"]=title;
        }
        if (!meeting || Yes(ev,"timeChanged")) {
            Check(ev.ContainsKey("allDay") && ev["allDay"] is bool,"Выберите время события.");
            var from=Stamp(start,day);
            var to=Stamp(end,day);
            Check(to>from,"Окончание события должно быть позже начала.");
            string field = day ? "date" : "dateTime";
            if (!meeting || Str(Child(original,"start"),field)=="" ||
                from!=Stamp(Str(Child(original,"start"),field),day) || to!=Stamp(Str(Child(original,"end"),field),day)) {
                Map startData = new Map{{field,start}}, endData = new Map{{field,end}};
                if (!create) {
                    string clear = day ? "dateTime" : "date";
                    startData[clear] = endData[clear] = null;
                    if (day) startData["timeZone"] = endData["timeZone"] = null;
                }
                data["start"]=startData;
                data["end"]=endData;
            }
        }
        if (create || meeting) ApplyRecurrence(ev,data,original);
        invite=meet=false;
        // An absent description must preserve Google's original HTML. An explicit empty string clears it.
        if ((create || meeting) && ev.ContainsKey("invitationText")) {
            string invitation=Str(ev,"invitationText");
            Check(ev["invitationText"] is string && invitation.Length<=3000,
                "Текст приглашения должен быть не длиннее 3000 символов.");
            invitation=invitation.Replace("\r\n","\n").Replace('\r','\n').TrimEnd();
            if (create) {
                if (invitation!="") data["description"]=HttpUtility.HtmlEncode(invitation);
            } else {
                string prior=DescriptionText(Str(original,"description")).Replace("\r\n","\n").Replace('\r','\n').TrimEnd();
                if (invitation!=prior) data["description"]=invitation=="" ? null : HttpUtility.HtmlEncode(invitation);
            }
        }
        if (meeting) {
            bool hasGuests=MeetingGuests(original,ev,data);
            invite=(hasGuests || seriesGuests) && data.Count>0;
            Check(!invite || Yes(ev,"inviteConfirmed"),"Подтвердите отправку обновлений участникам встречи.");
            ApplyEventReminders(ev,data);
        }
        if (create) {
            data["id"]=id;
            ApplyEventReminders(ev,data);
            if (taskId!="") data["extendedProperties"]=new Map{{"private",new Map{{"ritmTaskId",taskId}}}};
            invite=AddGuests(ev,data);
            meet=Yes(ev,"meet");
            string url=Str(ev,"meetingUrl").Trim();
            Check(!ev.ContainsKey("meetingUrl") || ev["meetingUrl"] is string,"Проверьте ссылку на встречу.");
            Check(!meet || url=="","Выберите Google Meet или укажите свою ссылку на встречу.");
            if (url!="") {
                Check(SafeLink(url)!="","Укажите HTTPS-ссылку на встречу без имени пользователя и пароля.");
                data["location"]=url;
            }
            if (meet) data["conferenceData"]=new {
                createRequest=new { requestId=Guid.NewGuid().ToString("N"),conferenceSolutionKey=new { type="hangoutsMeet" } }
            };
        }
        return data;
    }
}

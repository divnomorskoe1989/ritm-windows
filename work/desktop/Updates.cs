using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Map = System.Collections.Generic.Dictionary<string,object>;

internal sealed class Updates
{
    internal sealed class Release {
        public Version Version;
        public string Notes, Digest;
        public int Size;
    }

    const int MaxSize = 48 * 1024 * 1024;
    static readonly Version Current = typeof(Updates).Assembly.GetName().Version;
    static readonly HttpClient Http = new HttpClient(new HttpClientHandler {
        AllowAutoRedirect=false, UseCookies=false
    }) { Timeout=TimeSpan.FromSeconds(60), MaxResponseContentBufferSize=MaxSize };
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength=1024*1024 };
    bool busy;
    internal bool Restart { get; private set; }
    Release offered;

    sealed class Notice : Exception { public Notice(string message) : base(message) {} }
    static string Field(Map data,string key) {
        object value;
        return data!=null && data.TryGetValue(key,out value) ? value as string : null;
    }
    static string Repository() {
        using (var stream=typeof(Updates).Assembly.GetManifestResourceStream("ritm-repository.txt")) {
            if (stream!=null) {
                using(var reader=new StreamReader(stream)) {
                    string repo=reader.ReadToEnd();
                    if (Regex.IsMatch(repo,@"\A[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}\z")) return repo;
                }
            }
        }
        throw new Notice("В этой сборке не указан репозиторий обновлений.");
    }
    internal static Release Parse(string text) {
        var data=Json.Deserialize<Map>(text);
        string tag=Field(data,"tag_name")??"";
        Version v;
        if (!object.Equals(data["draft"],false) || !object.Equals(data["prerelease"],false) ||
            !Regex.IsMatch(tag,@"\Av[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}\z") ||
            !Version.TryParse(tag.Substring(1),out v) || tag!="v"+v.ToString(3))
            throw new InvalidDataException();
        string notes=Field(data,"body")??"";
        var release=new Release {Version=new Version(v.Major,v.Minor,v.Build,0),
            Notes=notes.Length>3000 ? notes.Substring(0,3000)+"…" : notes};
        if (release.Version<=Current) return release;
        foreach (var item in (System.Collections.IList)data["assets"]) {
            var asset=item as Map;
            if (Field(asset,"name")!="Ritm.exe") continue;
            var digest=Field(asset,"digest")??"";
            if (release.Digest!=null || Field(asset,"state")!="uploaded" ||
                !Regex.IsMatch(digest,@"\Asha256:[a-fA-F0-9]{64}\z") ||
                !(asset["size"] is int) || (int)asset["size"]<=0 || (int)asset["size"]>MaxSize)
                throw new InvalidDataException();
            release.Size=(int)asset["size"];
            release.Digest=digest.Substring(7).ToLowerInvariant();
        }
        if (release.Digest==null) throw new Notice("Файл обновления пока недоступен. Проверьте позже.");
        return release;
    }

    internal static bool AssetHost(Uri uri) {
        return uri.IsAbsoluteUri && uri.Scheme=="https" && uri.IsDefaultPort && uri.UserInfo=="" &&
            (uri.Host=="release-assets.githubusercontent.com" || uri.Host=="objects.githubusercontent.com");
    }
    // Never use a URL from a web message or a release description.
    static async Task<byte[]> Fetch(string url,bool asset) {
        var uri=new Uri(url);
        for(int i=0;i<3;i++) {
            using(var request=new HttpRequestMessage(HttpMethod.Get,uri)) {
                request.Headers.UserAgent.ParseAdd("Ritm/"+Current.ToString(3));
                using (var response=await Http.SendAsync(request)) {
                    if (asset && (int)response.StatusCode>=300 && (int)response.StatusCode<400) {
                        uri=response.Headers.Location;
                        if (uri==null || !AssetHost(uri)) throw new InvalidDataException();
                        continue;
                    }
                    if (response.StatusCode==HttpStatusCode.NotFound)
                        throw new Notice("Выпуск пока недоступен. Проверьте позже или уточните, открыт ли репозиторий.");
                    if (response.StatusCode!=HttpStatusCode.OK) throw new HttpRequestException();
                    return await response.Content.ReadAsByteArrayAsync();
                }
            }
        }
        throw new InvalidDataException();
    }

    internal async Task<string> Handle(string payload) {
        if (payload.Length>1024 || !payload.Contains("update")) return null;
        Map input;
        try { input=Json.Deserialize<Map>(payload); } catch { return null; }
        string cmd=Field(input,"cmd"), id=Field(input,"requestId");
        if ((cmd!="updateCheck" && cmd!="updateInstall") || String.IsNullOrEmpty(id)) return null;
        if (busy) return Json.Serialize(new {cmd=cmd,requestId=id,ok=false,error="Проверка уже идёт."});
        busy=true;
        string error;
        try {
            string repo=Repository();
            if (cmd=="updateCheck") {
                offered=null;
                var bytes=await Fetch("https://api.github.com/repos/"+repo+"/releases/latest",false);
                var latest=Parse(Encoding.UTF8.GetString(bytes));
                if (latest.Version>Current) offered=latest;
                return Json.Serialize(new {cmd=cmd,requestId=id,ok=true,current=Current.ToString(3),
                    available=offered!=null,version=latest.Version.ToString(3),notes=latest.Notes});
            }
            var release=offered;
            if (release==null || Field(input,"version")!=release.Version.ToString(3))
                throw new Notice("Сначала проверьте доступную версию ещё раз.");
            var file=await Fetch("https://github.com/"+repo+"/releases/download/v"+release.Version.ToString(3)+"/Ritm.exe",true);
            await Task.Run(()=>Stage(file,release));
            Restart=true;
            return Json.Serialize(new {cmd=cmd,requestId=id,ok=true,installing=true});
        }
        catch(Notice ex) {error=ex.Message;}
        catch(UnauthorizedAccessException) {error="Нет доступа к папке приложения. Переместите «Ритм» в свою папку.";}
        catch(InvalidDataException) {error="Не удалось проверить выпуск. Обновление отменено.";}
        catch(IOException) {error="Не удалось записать обновление. Проверьте свободное место и доступ к папке.";}
        catch(HttpRequestException) {error="GitHub не отвечает или временно ограничил запросы. Попробуйте позже.";}
        catch(TaskCanceledException) {error="Истекло время ожидания GitHub. Повторите попытку.";}
        catch(Exception) {error="Обновление не удалось. Текущая версия сохранена.";}
        finally { busy=false; }
        return Json.Serialize(new {cmd=cmd,requestId=id,ok=false,error=error});
    }

    internal static string Hash(Stream stream) {
        using(var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant();
    }
    internal static void Verify(string path,Release release) {
        using(var stream=File.OpenRead(path)) {
            if (stream.Length!=release.Size || Hash(stream)!=release.Digest) throw new InvalidDataException();
            var name=AssemblyName.GetAssemblyName(path);
            if (name.Version!=release.Version || name.Version<=Current ||
                FileVersionInfo.GetVersionInfo(path).ProductName!="Ритм") throw new InvalidDataException();
        }
    }

    static string Self { get {return Process.GetCurrentProcess().MainModule.FileName;} }
    static string Signal(string key) {return @"Local\RitmUpdate-"+key;}
    static void Discard(string path) {
        try {File.Delete(path);} catch(IOException) {} catch(UnauthorizedAccessException) {}
    }
    // A copy of the running program waits for the main window to exit normally.
    // The target always comes from the live parent, never from JS or the command line.
    internal static void Stage(byte[] bytes,Release release) {
        string key=Guid.NewGuid().ToString("N"), prefix=Self+"."+key;
        string pending=prefix+".pending", helper=prefix+".worker.exe";
        try {
            using(var output=new FileStream(pending,FileMode.CreateNew,FileAccess.Write)) output.Write(bytes,0,bytes.Length);
            Verify(pending,release);
            File.Copy(Self,helper);
            using(var ready=new EventWaitHandle(false,EventResetMode.AutoReset,Signal(key))) {
                string args="--ritm-apply "+Process.GetCurrentProcess().Id+" "+key+" "+release.Version+" "+release.Digest+" "+release.Size;
                using(var process=Start(helper,args)) {
                    if (!ready.WaitOne(12000)) throw new Notice("Не удалось запустить установку. Закройте другие копии программы и повторите попытку.");
                }
            }
        } catch {Discard(pending);Discard(helper);throw;}
    }
    static Process Start(string path,string args) {
        return Process.Start(new ProcessStartInfo(path,args){UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(path)});
    }
    internal static void Replace(string pending,string target,string backup,Release release,Action launch) {
        Verify(pending,release);
        File.Replace(pending,target,backup);
        try { launch(); }
        catch { File.Replace(backup,target,null); throw; }
    }
    internal static bool HandleStartup(string[] args) {
        if (args.Length==2 && args[0]=="--ritm-updated" && Regex.IsMatch(args[1],@"\A[a-f0-9]{32}\z")) {
            string helper=Self+"."+args[1]+".worker.exe";
            Task.Run(()=>{for(int i=0;i<30 && File.Exists(helper);i++){Thread.Sleep(250);Discard(helper);}});
            return false;
        }
        if (args.Length==0 || args[0]!="--ritm-apply") return false;
        if (args.Length!=6 || !Regex.IsMatch(args[2],@"\A[a-f0-9]{32}\z")) return true;
        string target=null,pending=null;
        bool exited=false;
        try {
            string key=args[2];
            var release=new Release {Version=Version.Parse(args[3]),Digest=args[4],Size=Int32.Parse(args[5])};
            using(var parent=Process.GetProcessById(Int32.Parse(args[1]))) {
                target=parent.MainModule.FileName;
                string prefix=target+"."+key;
                if (!String.Equals(Self,prefix+".worker.exe",StringComparison.OrdinalIgnoreCase)) return true;
                pending=prefix+".pending";
                Verify(pending,release);
                using(var ready=EventWaitHandle.OpenExisting(Signal(key))) ready.Set();
                if (!parent.WaitForExit(60000)) return true;
                exited=true;
            }
            Replace(pending,target,target+"."+key+".previous",release,()=>{
                using(var app=Start(target,"--ritm-updated "+key)) {
                    if(app.WaitForExit(1500) && app.ExitCode!=0) throw new IOException();
                }
            });
            Discard(target+"."+key+".previous");
        }
        catch {
            if (exited) {
                MessageBox.Show("Не удалось завершить обновление. Проверьте папку приложения. Ваш профиль сохранён.","Ритм");
                if (File.Exists(target)) using(Start(target,"--ritm-updated "+args[2])) {}
            }
        }
        finally {if(pending!=null) Discard(pending);}
        return true;
    }
}

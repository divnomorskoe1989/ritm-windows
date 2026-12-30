#if CANCEL_TEST
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Web;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string,object>;

static class Program {
    public static readonly string Root=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,Guid.NewGuid().ToString("N"));
    public static byte[] Resource(string name) { throw new Exception("Unexpected credential access"); }
    static int Main() {
        try {
            new GoogleCalendar(new FakeAccess()).TestAccess().GetAwaiter().GetResult();
            return 0;
        } catch (Exception ex) { Console.Error.WriteLine(ex);return 1; }
    }
}

sealed class FakeAccess : HttpMessageHandler {
    internal const string Owner="owner@example.test",Member="member@example.test",Family="team@families.google.com";
    internal string listed,read,version="\"v1\"",role="reader",type="default",calendarRole="owner";
    internal int deletes,reads;
    internal bool stale,removed;
    internal string grantType,recipient,permission;
    internal int mutations;
    internal bool notify;
    internal Map granted;
    readonly JavaScriptSerializer json=new JavaScriptSerializer();
    static Map Rule(string id,string type,string value,string role,string tag="\"v1\"") {
        var scope=new Map{{"type",type}};
        if (value!=null) scope["value"]=value;
        return new Map{{"id",id},{"role",role},{"etag",tag},{"scope",scope}};
    }
    Task<HttpResponseMessage> Reply(object data) {
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(json.Serialize(data))});
    }
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage req,CancellationToken cancel) {
        if(req.Headers.Authorization!=null) throw new Exception("Unexpected authorization header");
        var path=Uri.UnescapeDataString(req.RequestUri.AbsolutePath);
        const string acl="/calendar/v3/calendars/"+Owner+"/acl";
        if(req.Method==HttpMethod.Get) {
            if(path=="/calendar/v3/users/me/calendarList/"+Owner || path=="/calendar/v3/users/me/calendarList/primary")
                return Reply(new {id=Owner,primary=true,accessRole=calendarRole});
            if(path==acl) {
                var items=new List<Map>{Rule("user:"+Owner,"user",Owner,"owner"),Rule("user:"+Member,"user",Member,"writer"),
                    Rule("group:"+Family,"group",Family,"owner")};
                if(!removed) items.Add(Rule("default","default",listed,"reader"));
                if(granted!=null) items.Add(granted);
                return Reply(new {items});
            }
            if(granted!=null && path==acl+"/"+granted["id"]) { reads++;return Reply(granted); }
            if(path==acl+"/default") { reads++;return Reply(Rule("default",type,read,role,version)); }
            if(path==acl+"/user:"+Member) { reads++;return Reply(Rule("user:"+Member,"user","other@example.test","writer")); }
        }
        if(grantType!=null) return Grant(req,path,acl);
        if(req.Method!=HttpMethod.Delete || path!=acl+"/default" || req.Headers.IfMatch.ToString()!="\"v1\"" ||
            req.Content!=null || reads!=1 || ++deletes!=1) throw new Exception("Unexpected ACL operation");
        removed=!stale;
        return Task.FromResult(new HttpResponseMessage(stale?HttpStatusCode.PreconditionFailed:HttpStatusCode.NoContent));
    }
    async Task<HttpResponseMessage> Grant(HttpRequestMessage req,string path,string acl) {
        mutations++;
        bool add=granted==null;
        var id=grantType=="default"?"default":grantType+":"+recipient;
        if(path!=(add?acl:acl+"/"+id) || req.Headers.IfMatch.ToString()!=(add?"":(string)granted["etag"]) ||
            reads!=(add?0:1)) throw new Exception("Grant path, version or validation read mismatch");
        reads=0;
        if(!add && req.Method==HttpMethod.Delete) {
            granted=null;
            return new HttpResponseMessage(HttpStatusCode.NoContent);
        }
        if(req.Method!=(add?HttpMethod.Post:HttpMethod.Put) ||
            HttpUtility.ParseQueryString(req.RequestUri.Query)["sendNotifications"]!=(notify?"true":"false"))
            throw new Exception("Unexpected grant method or notification flag");
        var data=(Map)json.DeserializeObject(await req.Content.ReadAsStringAsync());
        var scope=(Map)data["scope"];
        if((string)data["role"]!=permission || (string)scope["type"]!=grantType ||
            (grantType=="default" ? scope.ContainsKey("value") : (string)scope["value"]!=recipient))
            throw new Exception("Wrong grant payload");
        granted=Rule(id,grantType,grantType=="default"?"public-service-marker":recipient,permission,add?"\"v1\"":"\"v2\"");
        return await Reply(granted);
    }
}

internal sealed partial class GoogleCalendar {
    readonly FakeAccess server;
    internal GoogleCalendar(FakeAccess fake) {
        http.Dispose();
        http=new HttpClient(server=fake);
        canShare=true;
    }
    async Task<List<Map>> Rules() {
        var output=new Map();
        await CalendarAccess(new Map{{"calendarId",FakeAccess.Owner}},output);
        Check(Yes(output,"editable"),"Expected editable calendar");
        return (List<Map>)output["rules"];
    }
    Task Remove(Map rule) {
        return ChangeAccess(new Map{{"calendarId",FakeAccess.Owner},{"rule",rule},{"action","remove"},
            {"newRole",""},{"notify",false},{"confirmed",true}});
    }
    async Task Reject(Map rule,bool conflict=true) {
        server.reads=0;
        try { await Remove(rule); }
        catch(Notice ex) {
            Check(!conflict || ex.Message==AclConflict,"Wrong error for invalidated rule");
            Check(server.deletes==(server.stale?1:0) && !server.removed,"Unexpected change on conflict");
            return;
        }
        throw new Exception("Expected rejected ACL change");
    }
    Map GrantInput(Map rule,string action,string role,bool notify) {
        var input=new Map{{"calendarId",FakeAccess.Owner},{"rule",rule},{"action",action},
            {"newRole",role},{"notify",notify},{"confirmed",true}};
        if(Str(rule,"type")=="default") input["publicConfirmed"]=true;
        return input;
    }
    async Task RejectGrant(Map input) {
        int before=server.mutations;
        try { await ChangeAccess(input); }
        catch(Notice) { Check(server.mutations==before,"Invalid grant reached Google");return; }
        throw new Exception("Expected rejected grant");
    }
    async Task TestGrants() {
        server.removed=true;server.stale=false;
        foreach(var grant in new[]{
            new {kind="default",initial="freeBusyReader",updated="reader"},
            new {kind="default",initial="reader",updated="freeBusyReader"},
            new {kind="user",initial="reader",updated="writer"},
            new {kind="group",initial="reader",updated="writer"}}) {
            string kind=grant.kind;
            bool publicRule=kind=="default";
            server.grantType=kind;server.recipient=publicRule?"":kind+"@example.test";
            server.reads=server.mutations=0;
            var clean=new Map{{"type",kind},{"value",server.recipient}};
            var rule=clean;
            foreach(var action in new[]{"add","change"}) {
                var add=action=="add";
                server.notify=!publicRule && add;
                server.permission=add?grant.initial:grant.updated;
                var input=GrantInput(rule,action,server.permission,server.notify);
                var unconfirmed=new Map(input);unconfirmed["confirmed"]=false;
                await RejectGrant(unconfirmed);
                if(publicRule) {
                    var missing=new Map(input);missing.Remove("publicConfirmed");
                    await RejectGrant(missing);
                    var disguised=new Map(rule);disguised["value"]=FakeAccess.Member;
                    await RejectGrant(GrantInput(disguised,action,server.permission,false));
                    await RejectGrant(GrantInput(rule,action,server.permission,true));
                    foreach(var high in new[]{"writerWithoutPrivateAccess","writer","owner"}) await RejectGrant(GrantInput(rule,action,high,false));
                } else {
                    var mismatch=new Map(input);mismatch["publicConfirmed"]=true;
                    await RejectGrant(mismatch);
                }
                server.reads=0;
                await ChangeAccess(input);
                rule=(await Rules()).Single(r=>Str(r,"type")==kind && Str(r,"value")==server.recipient);
                Check(Str(rule,"role")==server.permission,"Grant did not persist");
                if(add) await RejectGrant(GrantInput(clean,"add",server.permission,server.notify));
            }
            await Remove(rule);
            Check(server.granted==null && server.mutations==3,"Expected POST, PUT, DELETE");
        }
    }
    internal async Task TestAccess() {
        const string marker="service-generated public scope";
        foreach(string value in new[]{marker,"",null}) foreach(string direct in new[]{marker,"",null}) {
            server.listed=value;server.read=direct;server.removed=false;server.deletes=server.reads=0;
            var before=await Rules();
            var rule=before.Single(x=>Str(x,"type")=="default");
            Check(!Yes(rule,"locked") && (string)rule["value"]=="","Public scope must not carry a recipient address");
            await Remove(rule);
            var after=await Rules();
            Check(server.deletes==1 && after.Count==3 && after.All(x=>Str(x,"type")!="default") &&
                after.Any(x=>Str(x,"value")==FakeAccess.Member && Str(x,"role")=="writer"),"Wrong recipients after removal");
        }
        server.removed=false;server.deletes=0;
        var rows=await Rules();
        foreach(var r in rows.Where(x=>Str(x,"value")==FakeAccess.Owner || Str(x,"value")==FakeAccess.Family)) {
            Check(Yes(r,"locked"),"Protected recipient was editable");
            r["locked"]=false;
            await Reject(r,false);
        }
        await Reject(rows.Single(r=>Str(r,"value")==FakeAccess.Member));
        var target=rows.Single(x=>Str(x,"type")=="default");
        server.calendarRole="writer";await Reject(target,false);server.calendarRole="owner";
        server.version="\"v2\"";await Reject(target);server.version="\"v1\"";
        server.role="freeBusyReader";await Reject(target);server.role="reader";
        server.type="domain";await Reject(target);server.type="default";
        server.stale=true;await Reject(target);
        await TestGrants();
        Console.WriteLine("ACL OK: public scope variants, public/user/group grants, confirmations, owner/family guards, stale rules and HTTP 412.");
    }
}
#endif

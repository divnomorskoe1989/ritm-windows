using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Web.Script.Serialization;
[assembly:System.Reflection.AssemblyVersion("2.9.0.0")]

class UpdateTest {
    static void Check(bool success) {
        if (!success) throw new Exception("Update assertion failed");
    }
    static void Reject(Action action) {
        try {action();} catch(Exception) {return;}
        throw new Exception("Invalid release accepted");
    }
    public static void Main(string[] args) {
        if (Updates.HandleStartup(args)) return;
        byte[] bytes=File.ReadAllBytes("candidate.exe");
        string digest=Updates.Hash(new MemoryStream(bytes));
        string json=new JavaScriptSerializer().Serialize(new {
            draft=false, prerelease=false, tag_name="v2.10.0", body="Test",
            assets=new[]{new {name="Ritm.exe",state="uploaded",digest="sha256:"+digest,size=bytes.Length}}
        });
        var latest=Updates.Parse(json);
        Check(latest.Version.ToString()=="2.10.0.0" && latest.Digest==digest && latest.Notes=="Test");
        Check(Updates.Parse(json.Replace("2.10.0","1.0.0")).Digest==null);
        Reject(()=>Updates.Parse(json.Replace("v2.10.0","v2.10.0-rc")));
        Reject(()=>Updates.Parse(json.Replace("false","true")));
        Reject(()=>Updates.Parse(json.Replace("sha256:","md5:")));
        Reject(()=>Updates.Parse(json.Replace("Ritm.exe","other.exe")));
        Check(Updates.AssetHost(new Uri("https://release-assets.githubusercontent.com/file")));
        Check(!Updates.AssetHost(new Uri("http://release-assets.githubusercontent.com/file")));
        Check(!Updates.AssetHost(new Uri("https://release-assets.githubusercontent.com.example.test/file")));
        Check(!Updates.AssetHost(new Uri("https://example.test/")));
        var instance=new Updates();
        var reply=instance.Handle("{\"cmd\":\"updateInstall\",\"requestId\":\"1\",\"version\":\"2.10.0\"}").Result;
        Check(reply.Contains("\"ok\":false") && !instance.Restart);
        Updates.Verify("candidate.exe",latest);
        Reject(()=>Updates.Verify("candidate.exe",Updates.Parse(json.Replace("2.10.0","2.11.0"))));
        File.WriteAllBytes("corrupt.bin",bytes.Select(b=>(byte)(b^1)).ToArray());
        Reject(()=>Updates.Verify("corrupt.bin",latest));
        File.WriteAllText("original","keep");
        File.Copy("candidate.exe","next");
        Reject(()=>Updates.Replace("next","original","previous",latest,()=>{throw new IOException();}));
        Check(File.ReadAllText("original")=="keep" && !File.Exists("previous"));
        Updates.Stage(bytes,latest);
        Console.WriteLine("Metadata, host, SHA-256, version, rollback and handoff OK");
    }
}

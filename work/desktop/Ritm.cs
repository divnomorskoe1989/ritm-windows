using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Media;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Ритм")]
[assembly: AssemblyProduct("Ритм")]
[assembly: AssemblyVersion("1.14.2.0")]

internal static class Program
{
#if SMOKE
    internal static readonly string Root = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "SmokeData");
    const string Name = @"Local\RitmPlanner.Test.1848cf43";
#else
    internal static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"RitmPlanner");
    const string Name = @"Local\RitmPlanner.1848cf43";
#endif
    internal static byte[] Resource(string name) {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var bytes = new MemoryStream()) {
            stream.CopyTo(bytes);
            return bytes.ToArray();
        }
    }

    internal static void Error(Exception error) {
#if SMOKE
        File.WriteAllText("smoke.log",error.ToString());
        Environment.ExitCode = 1;
#else
        MessageBox.Show("Не удалось открыть приложение. Проверьте наличие Microsoft Edge WebView2 Runtime и доступ к локальному хранилищу.\n\n" + error.GetBaseException().Message, "Ритм", MessageBoxButtons.OK,MessageBoxIcon.Error);
#endif
    }

    [STAThread]
    static void Main(string[] args) {
        try {
#if !SMOKE
            if (Updates.HandleStartup(args)) return;
#endif
            if (args.Contains("--license")) {
                MessageBox.Show(System.Text.Encoding.UTF8.GetString(Resource("WebView2-License.txt")), "Microsoft WebView2 SDK");
                return;
            }
            AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs evt) {
                var name = new AssemblyName(evt.Name).Name;
                if (name == "Microsoft.Web.WebView2.Core" || name == "Microsoft.Web.WebView2.WinForms")
                    return Assembly.Load(Resource(name + ".dll"));
                return null;
            };
            bool created;
            using (var signal = new EventWaitHandle(false,EventResetMode.AutoReset,Name,out created)) {
                if (!created) { signal.Set(); return; }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new Planner(signal));
            }
        } catch (Exception ex) { Error(ex); }
    }
}

sealed class Planner : Form
{
    const string Home = "https://ritm.invalid/";
    readonly WebView2 view = new WebView2();
    readonly System.Windows.Forms.Timer signals = new System.Windows.Forms.Timer { Interval = 300 };

    [StructLayout(LayoutKind.Sequential)]
    struct FlashInfo { public uint Size; public IntPtr Handle; public uint Flags, Count, Timeout; }
    [DllImport("user32.dll")] static extern bool FlashWindowEx(ref FlashInfo info);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr handle,int command);

    internal Planner(EventWaitHandle signal) {
        Text = "Ритм";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        float scale;
        using (var g = CreateGraphics()) scale = g.DpiX / 96f;
        MinimumSize = new Size(Math.Min(area.Width,740),Math.Min(area.Height,480));
        Size = new Size(Math.Min(area.Width,(int)(1380*scale)),Math.Min(area.Height,(int)(900*scale)));
        if (Width >= area.Width || Height >= area.Height) WindowState = FormWindowState.Maximized;
        view.Dock = DockStyle.Fill;
        Controls.Add(view);
        signals.Tick += delegate {
            if (!signal.WaitOne(0)) return;
            if (WindowState == FormWindowState.Minimized) ShowWindow(Handle,9);
            Activate();
        };
        signals.Start();
        FormClosed += delegate { signals.Dispose(); view.Dispose(); };
#if SMOKE
        Opacity = 0;
        ShowInTaskbar = false;
#endif
        Shown += LoadApp;
    }
#if SMOKE
    protected override bool ShowWithoutActivation { get {return true;} }
#endif
    async void LoadApp(object sender, EventArgs ev) {
        try {
            string dir = Path.Combine(Program.Root,"Runtime","1.0.4402.50");
            Directory.CreateDirectory(dir);
            var file = Path.Combine(dir,"WebView2Loader.dll");
            byte[] binary = Program.Resource("WebView2Loader.dll");
            if (!File.Exists(file) || !File.ReadAllBytes(file).SequenceEqual(binary)) File.WriteAllBytes(file,binary);
            CoreWebView2Environment.SetLoaderDllFolderPath(dir);
            var options = new CoreWebView2EnvironmentOptions("--disable-background-timer-throttling --disable-renderer-backgrounding --autoplay-policy=no-user-gesture-required");
            var env = await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.Root,"Profile"),options);
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            var core = view.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsSwipeNavigationEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            view.AllowExternalDrop = false;
            core.NavigationStarting += delegate(object _, CoreWebView2NavigationStartingEventArgs e) {
                e.Cancel = e.Uri != Home && !e.Uri.StartsWith("blob:" + Home, StringComparison.Ordinal);
            };
            core.NewWindowRequested += delegate(object _, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; };
            core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All,CoreWebView2WebResourceRequestSourceKinds.All);
            byte[] page = Program.Resource("app.html");
            core.WebResourceRequested += delegate(object _, CoreWebView2WebResourceRequestedEventArgs e) {
                if (e.Request.Uri == Home) {
                    e.Response = env.CreateWebResourceResponse(new MemoryStream(page,false),200,"OK",
                        "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'; frame-src 'self' about:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'");
                } else if (!e.Request.Uri.StartsWith("blob:" + Home,StringComparison.Ordinal)) {
                    e.Response = env.CreateWebResourceResponse(null,404,"Not Found","Cache-Control: no-store");
                }
            };
            var calendar = new GoogleCalendar();
            var updates = new Updates();
            core.WebMessageReceived += delegate(object _, CoreWebView2WebMessageReceivedEventArgs e) {
                if (e.Source != Home) return;
                string payload = e.WebMessageAsJson;
                if (payload.StartsWith("{",StringComparison.Ordinal) && payload.Length < 65536) {
                    // Finish the WebView callback before opening a file dialog.
                    BeginInvoke(new Action(async delegate {
                        if (IsDisposed) return;
                        var result = await updates.Handle(payload);
                        bool restart = result != null && updates.Restart;
                        if (result == null) result = await calendar.Handle(this,payload);
                        if (result != null && !IsDisposed && core.Source == Home) core.PostWebMessageAsJson(result);
                        if (restart && !IsDisposed) Close();
                    }));
                    return;
                }
                if (payload != "\"alarm\"" && payload != "\"flash\"") return;
                if (payload == "\"alarm\"") SystemSounds.Exclamation.Play();
                if (!ContainsFocus) {
                    var info = new FlashInfo {Size=(uint)Marshal.SizeOf(typeof(FlashInfo)),Handle=Handle,Flags=2,Count=6};
                    FlashWindowEx(ref info);
                }
            };
            core.DownloadStarting += SaveBackup;
            core.DocumentTitleChanged += delegate { if (core.DocumentTitle.Length > 0) Text = core.DocumentTitle; };
#if SMOKE
            await core.AddScriptToExecuteOnDocumentCreatedAsync("window.__ritmSmoke=true;window.__smokeErrors=[];addEventListener('error',e=>__smokeErrors.push(e.message));");
            core.NavigationCompleted += async delegate(object _, CoreWebView2NavigationCompletedEventArgs e) {
                try {
                    await System.Threading.Tasks.Task.Delay(750);
                    await core.ExecuteScriptAsync("window.__loaded=false;window.__msgs=0;addEventListener('message',e=>{if(e.data.type==='state'){__loaded=true;__msgs++}});document.getElementById('mindBtn').click();");
                    await System.Threading.Tasks.Task.Delay(850);
                    var report = await core.ExecuteScriptAsync("({url:location.href, title:document.title, googleReady:configured,googleBundled:bundled,canSignIn:!document.getElementById('connect').hidden,frameLoaded:window.__loaded,msgs:window.__msgs,maps:db.mind?.maps?.length,tasks:db.tasks.length, categories:db.cats.length, shown:document.querySelectorAll('.block').length, timer:db.timer.total, active:initDone, valid:validate(JSON.parse(localStorage.getItem('ritm.1'))).version, errors:window.__smokeErrors})");
                    File.WriteAllText("smoke.log",e.IsSuccess + " " + report);
                } catch(Exception error) { Program.Error(error); }
                Close();
            };
#endif
            core.Navigate(Home);
            view.Focus();
        } catch (Exception ex) { if (!IsDisposed) { Program.Error(ex); Close(); } }
    }

    void SaveBackup(object sender, CoreWebView2DownloadStartingEventArgs e) {
        if (!e.DownloadOperation.Uri.StartsWith("blob:" + Home,StringComparison.Ordinal)) { e.Cancel = true; return; }
        e.Handled = true;
#if SMOKE
        e.ResultFilePath = Path.Combine(Program.Root,"backup-test.json");
#else
        var deferral = e.GetDeferral();
        BeginInvoke(new Action(delegate {
            try {
                bool map = Path.GetExtension(e.ResultFilePath).Equals(".mymind", StringComparison.OrdinalIgnoreCase);
                using (var dialog = new SaveFileDialog { Title=map?"Сохранить карту":"Сохранить резервную копию", Filter=map?"MyMind (*.mymind)|*.mymind":"JSON (*.json)|*.json", DefaultExt=map?"mymind":"json",
                    FileName=Path.GetFileName(e.ResultFilePath), RestoreDirectory=true }) {
                    if (dialog.ShowDialog(this) == DialogResult.OK) e.ResultFilePath = dialog.FileName;
                    else e.Cancel = true;
                }
            } catch (Exception ex) {
                e.Cancel = true;
                MessageBox.Show(this,ex.Message,"Не удалось сохранить копию");
            } finally { deferral.Complete(); }
        }));
#endif
    }
}

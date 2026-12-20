using System;
using System.IO;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
class Campus : Form {
 readonly WebView2 web=new WebView2();
 Process server;
 readonly bool check=Array.IndexOf(Environment.GetCommandLineArgs(),"--check")>=0;
 [System.Runtime.InteropServices.DllImport("user32.dll")]static extern bool SetProcessDPIAware();
 [STAThread]static void Main(){
   SetProcessDPIAware(); Application.EnableVisualStyles(); Application.Run(new Campus());
 }
 Campus(){
   Text="饭小团  ·  校园管理台"; Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
   Size=new Size(1390,920);MinimumSize=new Size(950,650);StartPosition=FormStartPosition.CenterScreen;
   web.Dock=DockStyle.Fill; Controls.Add(web);
   Shown+=Start;
   FormClosed+=delegate{ if(server!=null&&!server.HasExited){server.StandardInput.Close();server.WaitForExit(1300);} };
 }
 async void Start(object sender,EventArgs args){
   try{
    var root=Directory.GetParent(AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\')).FullName;
    var runtime=Path.Combine(root,"runtime","node.exe");
    var ps=new ProcessStartInfo(File.Exists(runtime)?runtime:"node.exe","apps/admin/server.cjs --native --no-open");
    ps.WorkingDirectory=root;ps.UseShellExecute=false;ps.CreateNoWindow=true;ps.RedirectStandardInput=true;ps.RedirectStandardOutput=true;
    server=Process.Start(ps);
    var url=await server.StandardOutput.ReadLineAsync();
    if(url==null||!url.StartsWith("http://127.0.0.1:"))throw new Exception();
    var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"FanXiaoTuan","WebView");
    var env=await CoreWebView2Environment.CreateAsync(null,dir);
    await web.EnsureCoreWebView2Async(env);
    var core=web.CoreWebView2;
    core.Settings.IsPasswordAutosaveEnabled=false;core.Settings.IsGeneralAutofillEnabled=false;
    core.Settings.AreDefaultContextMenusEnabled=false;core.Settings.AreDevToolsEnabled=false;
    core.NavigationStarting+=(s,e)=>{if(!e.Uri.StartsWith(url,StringComparison.Ordinal))e.Cancel=true;};
    core.NewWindowRequested+=(s,e)=>{e.Handled=true;};
    if(check)core.NavigationCompleted+=async (s,e)=>{
     var ready=await core.ExecuteScriptAsync("Boolean(document.querySelector('#login form') && document.querySelector('nav button'))");
     Environment.ExitCode=ready=="true"?0:2;
     Close();
    };
    core.Navigate(url);
   }catch{if(check){Environment.ExitCode=3;Close();return;}MessageBox.Show("请检查管理台与项目目录是否完整，以及 WebView2 运行时是否可用。","管理台启动失败");Close();}
 }
}

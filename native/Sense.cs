// Ayudante de Margen: informa de la ventana activa y lee su texto accesible. No envía nada a internet.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

static class Sense {
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cb; public RECT mon, work; public uint flags; }
  [StructLayout(LayoutKind.Sequential)] struct LASTINPUT { public uint cb; public uint time; }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUT i);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int n);
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int s);

  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr dc, int m);
  [DllImport("gdi32.dll")] static extern bool StretchBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, int sw, int sh, uint op);

  static readonly object gate = new object();
  static StreamWriter output;
  static readonly HashSet<string> browsers = new HashSet<string> { "chrome", "msedge", "brave", "firefox", "opera", "vivaldi", "chromium" };
  static volatile bool secret;
  static long watched;

  static void Emit(string json) { lock (gate) { output.WriteLine(json); output.Flush(); } }

  static string Q(string s) {
    var b = new StringBuilder("\"");
    foreach (char c in s ?? "") {
      if (c == '"' || c == '\\') b.Append('\\').Append(c);
      else if (c == '\n') b.Append("\\n");
      else if (c < 32 || c == '\u2028' || c == '\u2029' || char.IsSurrogate(c)) b.Append("\\u").Append(((int)c).ToString("x4"));
      else b.Append(c);
    }
    return b.Append('"').ToString();
  }

  static string ProcName(uint pid) {
    try { using (var p = Process.GetProcessById((int)pid)) return p.ProcessName; } catch { return ""; }
  }

  // Una aplicación con el foco en un campo de contraseña no se lee. En hilo aparte: UI Automation puede tardar.
  static void WatchSecret() {
    while (true) {
      Thread.Sleep(600);
      if (Interlocked.Read(ref watched) == 0) { secret = false; continue; }
      try { var f = AutomationElement.FocusedElement; secret = f != null && f.Current.IsPassword; } catch { }
    }
  }

  static void Report() {
    IntPtr h = GetForegroundWindow();
    if (h == IntPtr.Zero) return;
    var t = new StringBuilder(1024); GetWindowText(h, t, t.Capacity);
    var c = new StringBuilder(256); GetClassName(h, c, c.Capacity);
    uint pid; GetWindowThreadProcessId(h, out pid);
    string proc = ProcName(pid), cls = c.ToString();
    RECT r; if (DwmGetWindowAttribute(h, 9, out r, 16) != 0) GetWindowRect(h, out r);
    var mi = new MONITORINFO(); mi.cb = Marshal.SizeOf(mi);
    GetMonitorInfo(MonitorFromWindow(h, 2), ref mi);
    bool desktop = cls == "Progman" || cls == "WorkerW";
    bool shell = cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd" || cls == "XamlExplorerHostIslandWindow" || cls == "ForegroundStaging"
      || cls == "NotifyIconOverflowWindow" || cls == "TopLevelWindowForOverflowXamlIsland" || proc == "StartMenuExperienceHost" || proc == "SearchHost" || proc == "ShellExperienceHost";
    bool covers = r.L <= mi.mon.L && r.T <= mi.mon.T && r.R >= mi.mon.R && r.B >= mi.mon.B;
    bool caption = (GetWindowLong(h, -16) & 0x00C00000) == 0x00C00000;
    int state; SHQueryUserNotificationState(out state);
    bool full = !desktop && !shell && ((covers && !caption) || state == 3 || state == 4);
    Interlocked.Exchange(ref watched, desktop || shell || browsers.Contains(proc.ToLowerInvariant()) ? 0 : h.ToInt64());
    var li = new LASTINPUT(); li.cb = 8; GetLastInputInfo(ref li);
    uint idle = unchecked((uint)Environment.TickCount - li.time);
    Emit("{\"t\":\"win\",\"hwnd\":" + h.ToInt64() + ",\"pid\":" + pid + ",\"proc\":" + Q(proc) + ",\"cls\":" + Q(cls) + ",\"title\":" + Q(t.ToString())
      + ",\"rect\":[" + r.L + "," + r.T + "," + (r.R - r.L) + "," + (r.B - r.T) + "],\"full\":" + B(full) + ",\"desktop\":" + B(desktop)
      + ",\"shell\":" + B(shell) + ",\"secret\":" + B(secret) + ",\"idle\":" + idle + "}");
  }
  static string B(bool v) { return v ? "true" : "false"; }

  // Recorre el árbol accesible con límite de tiempo y tamaño. Nunca incluye campos de contraseña.
  static void ReadText(string id, long hwnd) {
    var sb = new StringBuilder(); var seen = new HashSet<string>(); bool blocked = false;
    var clock = Stopwatch.StartNew();
    try {
      var queue = new Queue<AutomationElement>();
      queue.Enqueue(AutomationElement.FromHandle(new IntPtr(hwnd)));
      var walker = TreeWalker.ControlViewWalker;
      while (queue.Count > 0 && sb.Length < 16000 && clock.ElapsedMilliseconds < 1800) {
        var e = queue.Dequeue(); AutomationElement.AutomationElementInformation i;
        try { i = e.Current; } catch { continue; }
        if (i.IsPassword) { blocked = true; break; }
        if (!i.IsOffscreen) {
          string s = i.Name;
          object p;
          if (i.ControlType == ControlType.Document || i.ControlType == ControlType.Edit) {
            try { if (e.TryGetCurrentPattern(TextPattern.Pattern, out p)) s = ((TextPattern)p).DocumentRange.GetText(12000); } catch { }
          }
          if (!string.IsNullOrWhiteSpace(s) && seen.Add(s)) sb.Append(s.Trim()).Append('\n');
        }
        try { for (var k = walker.GetFirstChild(e); k != null && clock.ElapsedMilliseconds < 1800; k = walker.GetNextSibling(k)) queue.Enqueue(k); } catch { }
      }
    } catch { }
    Emit("{\"t\":\"text\",\"id\":" + Q(id) + ",\"blocked\":" + B(blocked) + ",\"text\":" + Q(blocked ? "" : sb.ToString()) + "}");
  }

  // Miniatura de la pantalla para buscar el hueco libre. Se queda en el PC.
  static void Thumb(string id, int x, int y, int w, int h) {
    int tw = 480, th = Math.Max(1, (int)Math.Round(480.0 * h / w));
    using (var bmp = new Bitmap(tw, th, PixelFormat.Format32bppRgb)) {
      using (var g = Graphics.FromImage(bmp)) {
        IntPtr d = g.GetHdc(), s = GetDC(IntPtr.Zero);
        SetStretchBltMode(d, 4); StretchBlt(d, 0, 0, tw, th, s, x, y, w, h, 0x00CC0020);
        ReleaseDC(IntPtr.Zero, s); g.ReleaseHdc(d);
      }
      var bits = bmp.LockBits(new Rectangle(0, 0, tw, th), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
      var raw = new byte[tw * th * 4]; Marshal.Copy(bits.Scan0, raw, 0, raw.Length); bmp.UnlockBits(bits);
      Emit("{\"t\":\"thumb\",\"id\":" + Q(id) + ",\"width\":" + tw + ",\"height\":" + th + ",\"data\":\"" + Convert.ToBase64String(raw) + "\"}");
    }
  }

  // Imagen de una sola ventana, nunca del resto de la pantalla.
  static void Shot(string id, long hwnd) {
    var h = new IntPtr(hwnd); RECT r; string data = "";
    if (GetForegroundWindow() == h && GetWindowRect(h, out r) && r.R - r.L > 80 && r.B - r.T > 80) {
      int w = r.R - r.L, ht = r.B - r.T; double k = Math.Min(1.0, 1280.0 / Math.Max(w, ht));
      using (var full = new Bitmap(w, ht, PixelFormat.Format24bppRgb)) {
        using (var g = Graphics.FromImage(full)) { IntPtr d = g.GetHdc(); PrintWindow(h, d, 2); g.ReleaseHdc(d); }
        using (var small = new Bitmap((int)(w * k), (int)(ht * k), PixelFormat.Format24bppRgb)) {
          using (var g = Graphics.FromImage(small)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.DrawImage(full, 0, 0, small.Width, small.Height); }
          ImageCodecInfo jpeg = null; foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") jpeg = c;
          var ep = new EncoderParameters(1); ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 82L);
          using (var m = new MemoryStream()) { small.Save(m, jpeg, ep); data = Convert.ToBase64String(m.ToArray()); }
        }
      }
    }
    Emit("{\"t\":\"shot\",\"id\":" + Q(id) + ",\"data\":\"" + data + "\"}");
  }

  static void Run(string line) {
    string[] a = line.Split(' ');
    if (a.Length < 3) return;
    if (a[0] == "text") ReadText(a[1], long.Parse(a[2]));
    else if (a[0] == "shot") Shot(a[1], long.Parse(a[2]));
    else if (a[0] == "thumb" && a.Length == 6) Thumb(a[1], int.Parse(a[2]), int.Parse(a[3]), int.Parse(a[4]), int.Parse(a[5]));
  }

  static void Main() {
    try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
    output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
    var w = new Thread(WatchSecret); w.IsBackground = true; w.Start();
    var loop = new Thread(delegate() { while (true) { try { Report(); } catch { } Thread.Sleep(400); } });
    loop.IsBackground = true; loop.Start();
    string line;
    while ((line = Console.In.ReadLine()) != null) {
      string job = line;
      var th = new Thread(delegate() { try { Run(job); } catch { } }); th.IsBackground = true; th.Start();
    }
  }
}

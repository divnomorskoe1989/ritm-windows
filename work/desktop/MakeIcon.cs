using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Collections.Generic;

class MakeIcon {
    static byte[] Draw(int size) {
        using (Bitmap source = new Bitmap(1024,1024))
        using (Graphics g = Graphics.FromImage(source))
        using (GraphicsPath path = new GraphicsPath()) {
            g.ScaleTransform(4,4);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            int d = 114;
            path.AddArc(6,6,d,d,180,90);
            path.AddArc(250-d,6,d,d,270,90);
            path.AddArc(250-d,250-d,d,d,0,90);
            path.AddArc(6,250-d,d,d,90,90);
            path.CloseFigure();
            using (var fill = new LinearGradientBrush(new Rectangle(0,0,256,256), Color.FromArgb(21,124,119), Color.FromArgb(4,68,70), 70)) {
                g.FillPath(fill,path);
            }
            using (Pen dial = new Pen(Color.White,17)) {
                dial.StartCap = dial.EndCap = LineCap.Round;
                dial.LineJoin = LineJoin.Round;
                g.DrawArc(dial,47,47,162,162,-17,284);
                g.DrawLines(dial,new Point[]{new Point(128,87), new Point(128,131),new Point(161,149)});
            }
            using (Pen accent = new Pen(Color.FromArgb(177,239,153),20)) {
                accent.StartCap = accent.EndCap = LineCap.Round;
                g.DrawArc(accent,47,47,162,162,-73,36);
            }
            using (var thumb = new Bitmap(size,size))
            using (var small = Graphics.FromImage(thumb))
            using (var data = new MemoryStream()) {
                small.PixelOffsetMode = PixelOffsetMode.Half;
                small.InterpolationMode = InterpolationMode.HighQualityBicubic;
                small.DrawImage(source,0,0,size,size);
                thumb.Save(data,ImageFormat.Png);
                return data.ToArray();
            }
        }
    }
    static void Main() {
        int[] sizes = {16,20,24,32,40,48,64,96,128,256};
        List<byte[]> images = new List<byte[]>();
        using(var file = new BinaryWriter(File.Create("ritm.ico"))) {
            file.Write((short)0); file.Write((short)1); file.Write((short)sizes.Length);
            int offset = 6 + 16 * sizes.Length;
            foreach (int size in sizes) {
                var png = Draw(size);
                images.Add(png);
                file.Write((byte)size);file.Write((byte)size);
                file.Write((short)0);file.Write((short)1);file.Write((short)32);
                file.Write(png.Length);file.Write(offset);offset += png.Length;
            }
            foreach (var image in images) file.Write(image);
        }
    }
}

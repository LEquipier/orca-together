# The desktop stays in RAM. Only the user-selected rectangle leaves this process.
param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class Dpi {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
[void][Dpi]::SetProcessDPIAware()
$bounds = [Windows.Forms.SystemInformation]::VirtualScreen
if ($SelfTest) { $bounds = [Drawing.Rectangle]::new(0,0,100,80) }
$desktop = [Drawing.Bitmap]::new($bounds.Width,$bounds.Height)
$graphics = [Drawing.Graphics]::FromImage($desktop)
if ($SelfTest) { $graphics.Clear([Drawing.Color]::Purple) }
else { $graphics.CopyFromScreen($bounds.Location,[Drawing.Point]::Empty,$bounds.Size) }
$graphics.Dispose()
$form = [Windows.Forms.Form]::new()
$form.StartPosition = 'Manual'
$form.FormBorderStyle = 'None'
$form.AutoScaleMode = 'None'
$form.Bounds = $bounds
$form.TopMost = $true
$form.ShowInTaskbar = $false
$form.Cursor = [Windows.Forms.Cursors]::Cross
$form.KeyPreview = $true
$form.BackgroundImage = $desktop
$form.BackgroundImageLayout = 'None'
$shade = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(94,0,0,0))
$pen = [Drawing.Pen]::new([Drawing.Color]::Aquamarine,2)
$script:anchor = $null
$script:selection = [Drawing.Rectangle]::Empty
$form.Add_Shown({$form.Activate()})
$form.Add_KeyDown({if ($_.KeyCode -eq 'Escape') {$form.Close()}})
$form.Add_MouseDown({
    if ($_.Button -eq 'Right') {$form.Close(); return}
    $script:anchor = $_.Location
    $form.Capture = $true
})
$form.Add_MouseMove({
    if (!$script:anchor) {return}
    $a = $script:anchor
    $r = [Drawing.Rectangle]::new([Math]::Min($a.X,$_.X),[Math]::Min($a.Y,$_.Y),
        [Math]::Abs($a.X-$_.X),[Math]::Abs($a.Y-$_.Y))
    $script:selection = [Drawing.Rectangle]::Intersect($r,$form.ClientRectangle)
    $form.Invalidate()
})
$form.Add_Paint({
    $g = $_.Graphics
    $g.FillRectangle($shade,$form.ClientRectangle)
    $r = $script:selection
    if ($r.Width -gt 0 -and $r.Height -gt 0) {
        $g.DrawImage($desktop,$r,$r,[Drawing.GraphicsUnit]::Pixel)
        $g.DrawRectangle($pen,$r)
    }
})
$form.Add_MouseUp({
    if ($script:selection.Width -ge 3 -and $script:selection.Height -ge 3) {
        $form.DialogResult = 'OK'
        $form.Close()
    } else { $script:anchor = $null }
})
if ($SelfTest) { $script:selection = [Drawing.Rectangle]::new(5,5,64,48) }
if ($SelfTest -or $form.ShowDialog() -eq 'OK') {
    $r = $script:selection
    $scale = [Math]::Min(1.0,1800.0/[Math]::Max($r.Width,$r.Height))
    do {
        $target = [Drawing.Bitmap]::new([Math]::Max(1,[int]($r.Width*$scale)),[Math]::Max(1,[int]($r.Height*$scale)))
        $g = [Drawing.Graphics]::FromImage($target)
        $g.InterpolationMode = 'HighQualityBicubic'
        $g.DrawImage($desktop,[Drawing.Rectangle]::new(0,0,$target.Width,$target.Height),$r,[Drawing.GraphicsUnit]::Pixel)
        $g.Dispose()
        $stream = [IO.MemoryStream]::new()
        $target.Save($stream,[Drawing.Imaging.ImageFormat]::Jpeg)
        $bytes = $stream.ToArray()
        $stream.Dispose()
        $target.Dispose()
        $scale *= 0.8
    } while ($bytes.Length -gt 500000)
    [Console]::Write([Convert]::ToBase64String($bytes))
}
$shade.Dispose()
$pen.Dispose()
$form.Dispose()
$desktop.Dispose()

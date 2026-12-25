$writeDir = $PSScriptRoot
[System.IO.Directory]::SetCurrentDirectory($writeDir)
Set-Location $writeDir

$exePath = Join-Path $writeDir "InkPad.exe"

if (Test-Path $exePath) {
    try {
        $bytes = [System.IO.File]::ReadAllBytes($exePath)
        $asm = [System.Reflection.Assembly]::Load($bytes)
        $entry = $asm.GetType("InkPadLauncher").GetMethod("Main", [System.Reflection.BindingFlags]"Static,Public,NonPublic")
        $entry.Invoke($null, $null)
    } catch {
        $_ | Out-File (Join-Path $writeDir "error.log") -Encoding utf8
    }
}

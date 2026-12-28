$ErrorActionPreference = "Stop"

$programa = "com.revisor.texto"
$destino = Join-Path $env:USERPROFILE ".revisor-texto"

foreach ($navegador in "Microsoft\Edge", "Google\Chrome") {
    $chave = "HKCU:\Software\$navegador\NativeMessagingHosts\$programa"
    if (Test-Path $chave) { Remove-Item $chave }
}
Get-Process java -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -like "$destino\*" } |
    Stop-Process -Force -Confirm:$false
Start-Sleep -Milliseconds 500
if (Test-Path $destino) { Remove-Item -Recurse -Force $destino }

Write-Host "O corretor local foi removido."

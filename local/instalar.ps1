$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$programa = "com.revisor.texto"
$extensao = "kmaioidfpjmlkhpombaibjmpbcninped"
$destino = Join-Path $env:USERPROFILE ".revisor-texto"
$temporaria = Join-Path $env:TEMP "revisor-texto"

$pacotes = @(
    @{
        Nome = "Java"
        Pasta = "java"
        Url = "https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jre_x64_windows_hotspot_21.0.13.1_2.zip"
        Hash = "e15ee1e54a5a3b38027a09cedfa87bc3348d7dd3ce50866dd3d9671d7fffc6c1"
    },
    @{
        Nome = "LanguageTool"
        Pasta = "languagetool"
        Url = "https://languagetool.org/download/LanguageTool-6.6.zip"
        Hash = "53600506b399bb5ffe1e4c8dec794fd378212f14aaf38ccef9b6f89314d11631"
    }
)

New-Item -ItemType Directory -Force $destino, $temporaria | Out-Null

Get-Process java -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -like "$destino\*" } |
    Stop-Process -Force -Confirm:$false
Start-Sleep -Milliseconds 500

foreach ($pacote in $pacotes) {
    $pasta = Join-Path $destino $pacote.Pasta
    $versao = Join-Path $pasta "versao.txt"
    if ((Test-Path $versao) -and ((Get-Content $versao) -eq $pacote.Hash)) {
        Write-Host "$($pacote.Nome): já instalado"
        continue
    }
    $zip = Join-Path $temporaria "$($pacote.Pasta).zip"
    if (-not (Test-Path $zip) -or (Get-FileHash $zip).Hash -ne $pacote.Hash) {
        Write-Host "$($pacote.Nome): baixando..."
        Invoke-WebRequest $pacote.Url -OutFile $zip -UseBasicParsing
    }
    if ((Get-FileHash $zip).Hash -ne $pacote.Hash) {
        Remove-Item $zip
        throw "O arquivo do $($pacote.Nome) veio diferente do esperado. Tente de novo."
    }
    Write-Host "$($pacote.Nome): instalando..."
    if (Test-Path $pasta) { Remove-Item -Recurse -Force $pasta }
    New-Item -ItemType Directory $pasta | Out-Null
    & "$env:SystemRoot\System32\tar.exe" -xf $zip -C $pasta --strip-components=1
    if ($LASTEXITCODE -ne 0) { throw "Não foi possível extrair o $($pacote.Nome)." }
    Set-Content $versao $pacote.Hash
    Remove-Item $zip
}

Copy-Item (Join-Path $PSScriptRoot "corretor.jar") $destino -Force

$iniciar = @'
@echo off
cd /d "%~dp0"
java\bin\java.exe -Xmx768m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -Dfile.encoding=UTF-8 -cp "corretor.jar;languagetool\languagetool.jar;languagetool\libs\*;languagetool" Corretor 2>nul
'@
$semBom = New-Object System.Text.UTF8Encoding $false
$bat = Join-Path $destino "iniciar.bat"
[IO.File]::WriteAllText($bat, $iniciar, $semBom)

$manifesto = Join-Path $destino "$programa.json"
$dados = @{
    name = $programa
    description = "Corretor local do Revisor de Texto"
    path = $bat
    type = "stdio"
    allowed_origins = @("chrome-extension://$extensao/")
} | ConvertTo-Json
[IO.File]::WriteAllText($manifesto, $dados, $semBom)

foreach ($navegador in "Microsoft\Edge", "Google\Chrome") {
    $chave = "HKCU:\Software\$navegador\NativeMessagingHosts\$programa"
    New-Item $chave -Force | Out-Null
    Set-ItemProperty $chave "(default)" $manifesto
}

Write-Host "Pronto. O corretor local foi instalado em $destino"

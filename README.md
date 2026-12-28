# Revisor de Texto

Extensão para Edge e Chrome que corrige ortografia, gramática e pontuação nos campos de texto dos sites. Fiz para uso próprio, pensando em português do Brasil.

A correção usa o [LanguageTool](https://languagetool.org) rodando no próprio computador. O navegador abre o corretor quando você pede uma revisão, e ele fecha sozinho depois de 10 minutos sem uso.

## Instalação

Precisa de Windows 10 ou 11 de 64 bits e cerca de 600 MB livres.

1. Baixe ou clone este repositório.
2. Abra o PowerShell na pasta do projeto e rode:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\local\instalar.ps1
   ```

   Ele baixa o Java e o LanguageTool (cerca de 300 MB) para `.revisor-texto`, na sua pasta de usuário. Não precisa ser administrador.
3. Abra `edge://extensions` ou `chrome://extensions` e ative o **Modo do desenvolvedor**.
4. Clique em **Carregar sem pacote** (no Chrome, **Carregar sem compactação**) e escolha a pasta do projeto.
5. Recarregue as abas que já estavam abertas.

Não apague a pasta depois de instalar, porque o navegador continua usando os arquivos dela.

## Uso

Escreva em um campo de texto e clique no botão verde, ou aperte `Alt+R`. As sugestões aparecem em um painel, e você pode aceitar uma por uma ou corrigir tudo de uma vez. `Ctrl+Z` desfaz.

A primeira revisão demora uns 10 a 15 segundos, enquanto o corretor abre. Logo depois da instalação pode demorar mais. As seguintes são quase imediatas.

No ícone da extensão dá para trocar o idioma, editar o dicionário, desativar em um site e ligar a revisão automática.

## Privacidade

Com o corretor local, o texto não sai do computador.

Se preferir não instalar nada, escolha **Servidor público** no ícone da extensão. Nesse caso o texto é enviado ao LanguageTool, que aceita cerca de 20 revisões por minuto e pede para não receber requisições automáticas. Deixe a revisão automática desligada e evite textos confidenciais.

## Limitações

- Alguns erros que dependem do contexto passam.
- Nomes próprios e gírias podem ser apontados como erro. Dá para adicioná-los ao dicionário.
- Enquanto está aberto, o corretor local usa cerca de 600 MB de memória.
- Não deve funcionar no Google Docs.

## Desenvolvimento

O corretor local está em `local/Corretor.java`. Para recompilar, use um JDK 17 ou mais novo:

```powershell
$lt = "$env:USERPROFILE\.revisor-texto\languagetool"
javac --release 17 -encoding UTF-8 -cp "$lt\languagetool.jar;$lt\libs\*" -d build local\Corretor.java
jar cf local\corretor.jar -C build .
```

Depois rode o instalador de novo.

## Remover

```powershell
powershell -ExecutionPolicy Bypass -File .\local\desinstalar.ps1
```

Depois remova a extensão na página de extensões do navegador.

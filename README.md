# Revisor de Texto

Extensão para Edge e Chrome que corrige ortografia, gramática e pontuação nos campos de texto dos sites. Fiz para uso próprio, pensando em português do Brasil.

A correção usa o [LanguageTool](https://languagetool.org) rodando no próprio computador. O corretor abre junto com o navegador, em segundo plano e sem janela, e fecha com ele.

## Instalação

Precisa de Windows 10 ou 11 de 64 bits e cerca de 600 MB livres.

1. Baixe ou clone este repositório.
2. Dê dois cliques em `instalar.cmd`. Ele baixa o Java e o LanguageTool (cerca de 300 MB) para `.revisor-texto`, na sua pasta de usuário. Não precisa ser administrador.
3. Abra `edge://extensions` ou `chrome://extensions` e ative o **Modo do desenvolvedor**.
4. Clique em **Carregar sem pacote** (no Chrome, **Carregar sem compactação**) e escolha a pasta do projeto.
5. Recarregue as abas que já estavam abertas.

A instalação do passo 2 é feita uma vez em cada computador. O navegador não permite que uma extensão instale programas sozinha.

Não apague a pasta depois de instalar, porque o navegador continua usando os arquivos dela.

## Uso

Escreva em um campo de texto e clique no botão verde, ou aperte `Alt+R`. As sugestões aparecem em um painel, e você pode aceitar uma por uma ou corrigir tudo de uma vez. `Ctrl+Z` desfaz.

O botão de corrigir tudo deixa de fora o que é duvidoso, como nomes próprios, gírias e casos com mais de uma resposta possível. Essas sugestões aparecem com a marca **Confira**.

O corretor costuma levar de 10 a 30 segundos para ficar pronto depois que o navegador abre, ou mais se o computador estiver lento ou ocupado. Se preferir economizar memória, desligue **Abrir junto com o navegador** no ícone da extensão, e ele só abre na primeira revisão.

No ícone da extensão dá para trocar o idioma, desativar em um site e ligar a revisão automática. A opção **Sublinhar os erros no texto** vem desligada. Com ela ligada, os erros aparecem sublinhados enquanto você escreve, em vermelho, ou em amarelo quando vale conferir. Clique na palavra para ver as correções. Nesse campo, o corretor do navegador fica desativado para não marcar a mesma palavra duas vezes. Funciona só com o corretor no próprio computador.

Em **Meu dicionário** você edita as palavras aceitas e pode exportar ou importar a lista em um arquivo de texto.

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

Depois rode `instalar.cmd` de novo.

## Remover

Dê dois cliques em `desinstalar.cmd` e remova a extensão na página de extensões do navegador.

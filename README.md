# Revisor de Texto

Extensão para Edge e Chrome que corrige ortografia, gramática e pontuação nos campos de texto dos sites. Fiz para uso próprio, pensando em português do Brasil.

## Instalação

1. Baixe ou clone este repositório.
2. Abra `edge://extensions` ou `chrome://extensions`.
3. Ative o **Modo do desenvolvedor**.
4. Clique em **Carregar sem pacote** (no Chrome, **Carregar sem compactação**) e escolha a pasta do projeto.
5. Recarregue as abas que já estavam abertas.

Não apague a pasta depois de instalar, porque o navegador continua usando os arquivos dela.

## Uso

Escreva em um campo de texto e clique no botão verde, ou aperte `Alt+R`. As sugestões aparecem em um painel, e você pode aceitar uma por uma ou corrigir tudo de uma vez. `Ctrl+Z` desfaz.

No ícone da extensão dá para trocar o idioma, editar o dicionário, desativar em um site e ligar a revisão automática.

## Privacidade

A correção é feita pelo [LanguageTool](https://languagetool.org). Quando você pede uma revisão, o texto do campo é enviado para o servidor público deles. Evite usar com informações confidenciais.

A revisão automática vem desligada. O servidor público pede para não receber requisições automáticas, então é melhor deixar assim.

## Limitações

- Alguns erros que dependem do contexto passam, como "os meninos foi".
- Nomes próprios e gírias podem ser apontados como erro. Dá para adicioná-los ao dicionário.
- O serviço gratuito aceita cerca de 20 revisões por minuto.
- Não deve funcionar no Google Docs.

importScripts("core.js");

const API = "https://api.languagetool.org/v2/check";

async function consultar(texto, idioma) {
  const corpo = new URLSearchParams({ text: texto, language: idioma, level: "picky" });
  if (idioma === "auto") corpo.set("preferredVariants", "pt-BR,en-US");
  let r;
  try {
    r = await fetch(API, { method: "POST", body: corpo, credentials: "omit", signal: AbortSignal.timeout(20000) });
  } catch {
    throw new Error("Não foi possível falar com o corretor. Verifique sua internet e tente de novo.");
  }
  if (r.status === 429) throw new Error("Limite gratuito atingido. Espere um minuto e tente de novo.");
  if (!r.ok) throw new Error(`O corretor não conseguiu responder agora (erro ${r.status}).`);
  return r.json();
}

async function revisar(texto) {
  if (texto.length > LIMITE_TEXTO)
    throw new Error(`Texto longo demais. O limite é de ${LIMITE_TEXTO.toLocaleString("pt-BR")} caracteres.`);
  const { idioma } = await chrome.storage.local.get(PADROES);
  const erros = [];
  let portugues = idioma.startsWith("pt");
  for (const bloco of dividirTexto(texto)) {
    if (!bloco.texto.trim()) continue;
    const dados = await consultar(bloco.texto, idioma);
    if (dados.language.code.startsWith("pt")) portugues = true;
    for (const m of dados.matches) {
      const original = bloco.texto.substr(m.offset, m.length);
      erros.push({
        inicio: bloco.inicio + m.offset,
        original,
        sugestoes: ordenarSugestoes(original, m.replacements.slice(0, 4).map((s) => s.value)),
        mensagem: m.message,
        ortografia: m.rule.issueType === "misspelling",
      });
    }
  }
  return semSobreposicao(portugues ? [...regrasDeEspaco(texto), ...erros, ...regrasLocais(texto)] : erros);
}

chrome.runtime.onMessage.addListener((msg, _origem, responder) => {
  if (msg.tipo !== "revisar") return;
  revisar(msg.texto).then(
    (erros) => responder({ erros }),
    (e) => responder({ falha: e.message })
  );
  return true;
});

chrome.commands.onCommand.addListener(async (comando, aba) => {
  if (comando !== "revisar" || !aba?.id) return;
  chrome.tabs.sendMessage(aba.id, { tipo: "atalho" }).catch(() => {});
});

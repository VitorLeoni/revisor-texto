const $ = (id) => document.getElementById(id);
const avisar = (texto) => { $("aviso").textContent = texto; };
const contar = (n) => (n === 1 ? "1 palavra" : `${n} palavras`);
const mostrar = (palavras) => { $("palavras").value = palavras.join("\n"); };

function lerArquivo(dados) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(dados); }
  catch { return new TextDecoder("windows-1252").decode(dados); }
}

chrome.storage.local.get(PADROES).then((c) => mostrar(c.palavras));

$("palavras").oninput = () => chrome.storage.local.set({ palavras: limparPalavras($("palavras").value) });

chrome.storage.onChanged.addListener((mudancas, area) => {
  if (area === "local" && mudancas.palavras && document.activeElement !== $("palavras"))
    mostrar(mudancas.palavras.newValue ?? []);
});

$("exportar").onclick = () => {
  const palavras = limparPalavras($("palavras").value);
  if (!palavras.length) { avisar("O dicionário está vazio."); return; }
  const url = URL.createObjectURL(new Blob([palavras.join("\r\n") + "\r\n"], { type: "text/plain" }));
  Object.assign(document.createElement("a"), { href: url, download: "revisor-dicionario.txt" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  avisar(`${contar(palavras.length)} no arquivo revisor-dicionario.txt.`);
};

$("importar").onclick = () => $("arquivo").click();

$("arquivo").onchange = async () => {
  const arquivo = $("arquivo").files[0];
  $("arquivo").value = "";
  if (!arquivo) return;
  if (arquivo.size > 1024 * 1024) { avisar("Arquivo grande demais. O limite é 1 MB."); return; }
  const atuais = limparPalavras($("palavras").value);
  const juntas = limparPalavras([...atuais, lerArquivo(await arquivo.arrayBuffer())].join("\n"));
  await chrome.storage.local.set({ palavras: juntas });
  mostrar(juntas);
  const novas = juntas.length - atuais.length;
  avisar(novas ? `${contar(novas)} ${novas === 1 ? "adicionada" : "adicionadas"}.` : "Nenhuma palavra nova no arquivo.");
};

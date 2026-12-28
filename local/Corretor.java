import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.EOFException;
import java.io.OutputStream;
import java.io.PrintStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import org.languagetool.DetectedLanguage;
import org.languagetool.JLanguageTool;
import org.languagetool.Languages;
import org.languagetool.language.identifier.LanguageIdentifierService;
import org.languagetool.markup.AnnotatedTextBuilder;
import org.languagetool.rules.RuleMatch;

public class Corretor {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final int LIMITE = 1024 * 1024;
    private static final Map<String, JLanguageTool> CORRETORES = new HashMap<>();
    private static final Map<String, String> VARIANTES = Map.of("pt", "pt-BR", "en", "en-US", "es", "es");

    public static void main(String[] args) throws Exception {
        OutputStream saida = System.out;
        System.setOut(new PrintStream(OutputStream.nullOutputStream()));
        DataInputStream entrada = new DataInputStream(new BufferedInputStream(System.in));
        long minutos = Long.getLong("revisor.minutos", 10L);
        ScheduledExecutorService relogio = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r);
            t.setDaemon(true);
            return t;
        });

        while (true) {
            ScheduledFuture<?> desligar = relogio.schedule(() -> Runtime.getRuntime().halt(0), minutos, TimeUnit.MINUTES);
            JsonNode pedido;
            try {
                pedido = ler(entrada);
            } catch (EOFException fim) {
                return;
            }
            if (!desligar.cancel(false)) return;
            responder(saida, pedido);
        }
    }

    private static JsonNode ler(DataInputStream entrada) throws Exception {
        int tamanho = Integer.reverseBytes(entrada.readInt());
        if (tamanho < 0 || tamanho > LIMITE) throw new EOFException();
        byte[] dados = new byte[tamanho];
        entrada.readFully(dados);
        return JSON.readTree(dados);
    }

    private static void responder(OutputStream saida, JsonNode pedido) throws Exception {
        ObjectNode resposta = JSON.createObjectNode();
        resposta.set("id", pedido.get("id"));
        try {
            resposta.set("dados", revisar(pedido.path("texto").asText(), pedido.path("idioma").asText("pt-BR")));
        } catch (Exception | LinkageError e) {
            resposta.put("falha", String.valueOf(e.getMessage()));
        }
        byte[] dados = JSON.writeValueAsBytes(resposta);
        saida.write(ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(dados.length).array());
        saida.write(dados);
        saida.flush();
    }

    private static ObjectNode revisar(String texto, String idioma) throws Exception {
        String codigo = idioma.equals("auto") ? detectar(texto) : idioma;
        JLanguageTool corretor = CORRETORES.get(codigo);
        if (corretor == null) {
            corretor = new JLanguageTool(Languages.getLanguageForShortCode(codigo));
            CORRETORES.put(codigo, corretor);
        }
        List<RuleMatch> erros = corretor.check(
            new AnnotatedTextBuilder().addText(texto).build(), true,
            JLanguageTool.ParagraphHandling.NORMAL, null,
            JLanguageTool.Mode.ALL, JLanguageTool.Level.PICKY);

        ObjectNode dados = JSON.createObjectNode();
        dados.putObject("language").put("code", codigo);
        ArrayNode lista = dados.putArray("matches");
        for (RuleMatch erro : erros) {
            ObjectNode item = lista.addObject();
            item.put("message", erro.getMessage().replace("<suggestion>", "“").replace("</suggestion>", "”"));
            item.put("offset", erro.getFromPos());
            item.put("length", erro.getToPos() - erro.getFromPos());
            ArrayNode sugestoes = item.putArray("replacements");
            erro.getSuggestedReplacements().stream().limit(4).forEach(s -> sugestoes.addObject().put("value", s));
            item.putObject("rule")
                .put("id", erro.getRule().getId())
                .put("issueType", erro.getRule().getLocQualityIssueType().toString());
        }
        return dados;
    }

    private static String detectar(String texto) {
        DetectedLanguage idioma = LanguageIdentifierService.INSTANCE
            .getDefaultLanguageIdentifier(0, null, null, null)
            .detectLanguage(texto, List.of(), List.of("pt", "en", "es"));
        if (idioma == null || idioma.getDetectedLanguage() == null) return "pt-BR";
        return VARIANTES.getOrDefault(idioma.getDetectedLanguage().getShortCode(), "pt-BR");
    }
}

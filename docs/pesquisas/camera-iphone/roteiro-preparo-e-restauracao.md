# Roteiro de prova da câmera do iPhone: preparo e restauração

Parte do roteiro do ticket #429. O passo a passo em cada app está em [`roteiro-de-prova-por-app.md`](roteiro-de-prova-por-app.md) e as medidas em [`roteiro-medidas.md`](roteiro-medidas.md). Este arquivo prepara o aparelho antes da primeira medida e o devolve ao estado de antes depois da última.

## Preparo

Tudo no Mac de prova, dentro de uma cópia deste repositório no head que se quer provar (`ssh -t fm-mac lockf -t 3600 /tmp/fm-mac.lock bash -l` abre uma sessão que segura a trava até você sair; restaure o pacote antes de sair).

```sh
PASTA=/tmp/prova-camera-$(date +%Y%m%d-%H%M%S)
mkdir -p "$PASTA"
FERRAMENTAS=scripts/prova/camera
CASA_NO_IPHONE=/var/mobile/.nova-prova-camera
OPCOES="-i $HOME/.ssh/id_ed25519 -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=5 -o UserKnownHostsFile=$HOME/.ssh/known_hosts_iphone"
CAMINHO_NO_IPHONE=/var/jb/usr/bin:/usr/bin:/bin:/usr/sbin:/sbin
no_iphone() { ssh -p 2222 $OPCOES mobile@127.0.0.1 "PATH=$CAMINHO_NO_IPHONE $*"; }
como_root() { cat "$HOME/.config/iphone-sudo" | ssh -p 2222 $OPCOES mobile@127.0.0.1 "PATH=$CAMINHO_NO_IPHONE /var/jb/usr/bin/sudo -S -p '' $*"; }
trazer_do_iphone() { scp -P 2222 $OPCOES "mobile@127.0.0.1:$1" "$2"; }
para_o_iphone() { scp -P 2222 $OPCOES "$1" "mobile@127.0.0.1:$2"; }
no_iphone uname -m
```

A última linha tem de devolver `arm64`. O arquivo `~/.config/iphone-sudo` é o da senha do sudo do aparelho (o mesmo que o lote usa); a senha só passa pela entrada do `ssh`, nunca como argumento.

### 1. Guardar o pacote anterior

Usa os mesmos scripts que o lote usa (`scripts/prova/scripts-do-aparelho.js`), a partir de uma cópia deste repositório no Mac.

```sh
PACOTE=com.aquiles.obsgraph-bridge
CONTROLE=/var/tmp/obs-graph-bridge-control.json
for nome in GUARDAR IMPRESSAO DEVOLVER_A_CONFIGURACAO; do
  node -e "process.stdout.write(require('./scripts/prova/scripts-do-aparelho').$nome)" > "$PASTA/$nome.sh"
done
no_iphone "mkdir -p $CASA_NO_IPHONE && [ ! -e $CASA_NO_IPHONE/$PACOTE-anterior.deb ]"
for nome in GUARDAR IMPRESSAO DEVOLVER_A_CONFIGURACAO; do para_o_iphone "$PASTA/$nome.sh" "$CASA_NO_IPHONE/$nome.sh"; done
como_root sh "$CASA_NO_IPHONE/GUARDAR.sh" "$PACOTE" "$CASA_NO_IPHONE" "$CONTROLE"
como_root sh "$CASA_NO_IPHONE/IMPRESSAO.sh" "$PACOTE" "$CONTROLE" > "$PASTA/impressao-antes.txt"
trazer_do_iphone "$CASA_NO_IPHONE/$PACOTE-anterior.deb" "$PASTA/anterior.deb"
cat "$PASTA/impressao-antes.txt"
```

A pasta é própria da prova da câmera (`/var/mobile/.nova-prova-camera`, fora da do lote do iPhone, que pode não existir) e nasce com `mkdir -p`. O teste `[ ! -e ... -anterior.deb ]` é a proteção: se já há `-anterior.deb` lá, existe uma reserva de outra rodada no aparelho; o comando sai com erro, pare e veja de quem é antes de seguir. A primeira linha da impressão é a versão instalada agora; anote-a no relatório. Guarde também `$PASTA/anterior.deb` fora do repositório, em `~/Nova-AI-reservas/` (AGENTS.md, seção 5).

### 2. Instalar o pacote de mais registro

```sh
para_o_iphone /tmp/wf386-pacote/camera.deb "$CASA_NO_IPHONE/camera-registro.deb"
no_iphone dpkg-deb -f "$CASA_NO_IPHONE/camera-registro.deb" Version
como_root dpkg -i "$CASA_NO_IPHONE/camera-registro.deb"
como_root /var/jb/bin/launchctl kickstart -k system/com.apple.mediaserverd
no_iphone dpkg-query -W -f "'\${Version}\n'" "$PACOTE"
```

A versão que o `dpkg-deb` mostra tem de ser `0.1-41+quedas1` (ou `+medicao3`, se for a de observação) e a do `dpkg-query` tem de ser a mesma. Espere uns 10 s depois do reinício do serviço de mídia.

### 3. Vigia do estado

Um vigia lê o estado do aparelho a cada 1,5 s, em segundo plano, para a rodada inteira. Cada linha de `estado.jsonl` é um objeto JSON: uma leitura do estado, ou uma marca de cenário (`{"cenario": ..., "hora": ...}`).

```sh
vigia() {
  while :; do
    no_iphone cat /var/tmp/obs-graph-bridge-status.json 2>/dev/null \
      | jq -c '{hora: (now | floor), pid, faulted, contextLimitHits, graphCommitFailures, graphStopsSkipped, suppressedStarts, redirected, emittedVideo, emittedStill, emittedRecord, audioReplaced, audioDropped, audioFetchFailures, quedas: (.quedas | length)}' >> "$PASTA/estado.jsonl"
    sleep 1.5
  done
}
cenario() { jq -nc --arg c "$1" '{cenario: $c, hora: (now | floor)}' >> "$PASTA/estado.jsonl"; }
vigia &
VIGIA=$!
```

- O `pid` é o do serviço de mídia (`mediaserverd`) onde a ponte está carregada. **Se o `pid` muda, o serviço reiniciou**, e os contadores voltam a zero.
- Marque cada cenário no log com `cenario "<nome>"`. Para ver os `pid` de cada cenário (um só `pid` por cenário é o que E1 pede): `jq -s 'reduce .[] as $l ({c: "inicio", r: {}}; if $l.cenario then .c = $l.cenario elif $l.pid then .r[.c] += [$l.pid] else . end) | .r | map_values(unique)' "$PASTA/estado.jsonl"`.
- Os eventos de queda, com o motivo, estão em `no_iphone cat /var/tmp/obs-graph-bridge-quedas.jsonl` (tipos `falhou`, `parada-pulada` e `orcamento-de-buffers`; campos `tipo`, `motivo`, `hora`, `aplicativo`, `contextos`, `pid`).
- Relatórios do sistema sobre o serviço de mídia: `no_iphone ls -t /var/mobile/Library/Logs/CrashReporter/ | grep -i mediaserverd | head`.

### 4. A fonte de teste

A imagem e o som que o Nova manda têm de ter eventos que se achem depois no arquivo: **um quadro branco de 0,2 s a cada 2 s e, no mesmo instante, um tom de 1 kHz de 0,2 s** (720×1280, 30 quadros por segundo, som mono de 48 kHz), com o resto da imagem cinza e o som em silêncio. É a fonte das pesquisas Som e Reação. O Nova manda a imagem pelo `frame()` do CAM LIVE e o som pelo `pcm()` (como `alimentarAFonte` em `scripts/prova/roteiros/326-aparelho.js`), com a injeção ligada por `setCameraInjection(true)`.

Esta é a mesma fonte, em arquivo, para conferir as ferramentas de medida no próprio Mac antes de ir ao aparelho (a saída esperada está na seção "Conferir as ferramentas"):

```sh
ffmpeg -y -loglevel error \
  -f lavfi -i "color=c=0x303030:s=720x1280:r=30:d=10,drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='lt(mod(t,2),0.2)'" \
  -f lavfi -i "aevalsrc='sin(2*PI*1000*t)*lt(mod(t,2),0.2)':s=48000:d=10" \
  -ac 1 -c:v libx264 -pix_fmt yuv420p -c:a aac "$PASTA/fonte.mp4"
```

Sem uma fonte que pisque, a medida de atraso (F4) e a das telas coloridas (F8) não têm o que medir. Para as demais, vale qualquer imagem fixa.

### 5. Ligar e desligar a injeção

No Nova do head da PR (o que o ticket entrega), com o iPhone escolhido: ligar a câmera pelo cartão do iPhone, mandar a fonte e ligar a injeção. Para uma rodada "antes", a injeção fica desligada e só o pacote de teste está no aparelho. O controle do aparelho confirma: `no_iphone cat /var/tmp/obs-graph-bridge-control.json | jq -r .mode` mostra `inject` ligada e `observe` desligada.

## Conferir as ferramentas

As ferramentas de medida rodam no Mac (`ffmpeg`, `ffprobe`, `jq`, `python3`, `awk` e, para o EXIF, `swift`). Defina a função do atraso e rode tudo no `fonte.mp4` da seção "A fonte de teste" antes de ir ao aparelho:

```sh
atraso_imagem_som() {
  {
    ffprobe -v error -f lavfi -i "movie=$1,signalstats" -show_entries frame=pts_time:frame_tags=lavfi.signalstats.YAVG -of csv=p=0 | awk -f "$FERRAMENTAS/eventos-de-imagem.awk"
    ffprobe -v error -f lavfi -i "amovie=$1,aresample=48000,asetnsamples=n=480:p=0,astats=metadata=1:reset=1" -show_entries frame=pts_time:frame_tags=lavfi.astats.Overall.RMS_level -of csv=p=0 | awk -f "$FERRAMENTAS/eventos-de-som.awk"
  } | awk -f "$FERRAMENTAS/parear-imagem-e-som.awk"
}
atraso_imagem_som "$PASTA/fonte.mp4"
ffmpeg -loglevel error -ss 2 -t 0.15 -i "$PASTA/fonte.mp4" -vn -ac 1 -ar 48000 -f s16le - | python3 -I "$FERRAMENTAS/frequencia-do-tom.py" 48000
ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames,r_frame_rate -of default=nw=1 "$PASTA/fonte.mp4"
```

Esperado: quatro linhas `piscada N: ... atraso 0.000 s` (em 2, 4, 6 e 8 s) e `piscadas de imagem 4, tons 4`; depois `1000`; depois `r_frame_rate=30/1` e `nb_read_frames=300`. O leitor de EXIF (`swift "$FERRAMENTAS/ler-exif.swift" foto.heic`) só roda no Mac.

## Restaurar o pacote anterior

No fim de cada sessão, **mesmo que uma medida tenha falhado**, e antes de sair da trava do Mac:

```sh
kill $VIGIA $SERVIDOR $TUNEL 2>/dev/null
como_root dpkg -i "$CASA_NO_IPHONE/$PACOTE-anterior.deb"
como_root sh "$CASA_NO_IPHONE/DEVOLVER_A_CONFIGURACAO.sh" "$PACOTE" "$CASA_NO_IPHONE" "$CONTROLE"
como_root /var/jb/bin/launchctl kickstart -k system/com.apple.mediaserverd
como_root rm -f /var/tmp/obs-graph-bridge-quedas.jsonl /var/tmp/obs-graph-bridge-quedas.jsonl.1 /var/tmp/obs-graph-bridge-medicao.jsonl /var/tmp/obs-graph-bridge-metodos.json
como_root sh "$CASA_NO_IPHONE/IMPRESSAO.sh" "$PACOTE" "$CONTROLE" > "$PASTA/impressao-depois.txt"
diff "$PASTA/impressao-antes.txt" "$PASTA/impressao-depois.txt" && echo "o aparelho voltou ao estado de antes"
```

Passa quando o `diff` não mostra nada: a versão, os `sha256` do `.dylib`, do `.plist` e do arquivo de controle, as chaves autorizadas e o helper de idioma são os de antes (o mesmo que o lote confere). Se o `diff` mostrar diferença, **a reserva fica no aparelho** (`$CASA_NO_IPHONE`) e a trava não é solta: avise o chief antes de mexer de novo. Só depois de o `diff` limpo, apague a pasta de reserva (`como_root rm -rf "$CASA_NO_IPHONE"`), confira que nada ficou rodando (`pgrep -fl 'servidor-da-pagina|ssh .*-R 8765'` não mostra nada) e saia da trava.

Apague também, no iPhone, as mídias de prova da biblioteca de fotos (depois de copiadas), e os rascunhos do TikTok que ficaram no app.


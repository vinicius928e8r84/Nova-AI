# Roteiro de prova da câmera do iPhone: as medidas

Parte do roteiro do ticket #429. O passo a passo em cada app está em [`roteiro-de-prova-por-app.md`](roteiro-de-prova-por-app.md); o preparo do aparelho e a restauração, em [`roteiro-preparo-e-restauracao.md`](roteiro-preparo-e-restauracao.md). Os comandos usam as funções e variáveis definidas no preparo (`no_iphone`, `trazer_do_iphone`, `$PASTA`).

As cinco pesquisas, citadas pelas siglas abaixo:

| Sigla | Documento |
|---|---|
| **Quedas** | [`quedas-da-camera.md`](quedas-da-camera.md) |
| **Formato** | [`formato-pedido-por-app.md`](formato-pedido-por-app.md) |
| **Dados** | [`dados-da-foto-e-do-video-com-injecao.md`](dados-da-foto-e-do-video-com-injecao.md) |
| **Som** | [`som-por-app-com-injecao.md`](som-por-app-com-injecao.md) |
| **Reação** | [`reacao-ao-aparelho-com-injecao.md`](reacao-ao-aparelho-com-injecao.md) |


Cada medida tem um código, usado nas tabelas por app. A coluna "Passa quando" tira o critério do ticket (entre parênteses); onde o ticket não fixa número, o roteiro só pede que o valor seja registrado e comparado com a linha de base.

### Estabilidade (tickets #428, #430, #431, #432)

| Código | O que medir | Ferramenta | Linha de base | Passa quando |
|---|---|---|---|---|
| **E1** | O serviço de mídia não reiniciou | `pid` do vigia por cenário (o comando está em "Vigia do estado" de `roteiro-preparo-e-restauracao.md`) e relatórios de queda do sistema em `CrashReporter` | Quedas, "Tabela de quedas": 0 quedas na Câmera e no Instagram em todos os cenários; Safari: 4 reinícios em 10 aberturas de 3 s | um só `pid` no cenário (#432: se mudar, o Nova mostra o aviso claro; se não mudar, nenhum aviso) |
| **E2** | A marca de falha ficou desligada, ou desligou sozinha | `faulted` e `quedas` (tipo `falhou`) no vigia | Quedas, "Marca de falha presa": hoje fica ligada até reiniciar o serviço de mídia | `faulted=false` ao fim do cenário; se houve `falhou`, `faulted` volta a `false` sem reinício (#428) e continua `true` enquanto a condição vale |
| **E3** | Nenhuma falha de commit nem limite de contextos | `graphCommitFailures` e `contextLimitHits` | Quedas: 0 e 0, exceto o orçamento 0 (variante de teste) | os dois em 0 |
| **E4** | Grafo parado solto ao fechar a câmera fora da Câmera | `graphStopsSkipped` e eventos `parada-pulada`; memória do serviço de mídia (`no_iphone ps -ax -o rss=,comm= \| grep mediaserverd`) | Quedas, "Os dois números": 1 grafo parado vivo por fechamento (Safari 23, Instagram 5, Câmera 0); memória 27 MB recém-iniciado, 40 MB com o Safari encerrado, sem liberar em 4 min 50 s | depois de fechar a câmera, o grafo parado é solto: o contador novo de #430 desce (até lá, `graphStopsSkipped` sobe e a memória não baixa) |
| **E5** | O Safari aguenta aberturas rápidas | `pagina-de-prova.html` no modo `ciclos` (ver "Safari"): 10 ciclos de 3 s aberta e 3 s fechada, depois ciclos de 1,5 s aberta e 1,5 s a 4 s fechada logo depois de um reinício do serviço de mídia | Quedas: 10×3 s deu 4 reinícios; 6×(3 s aberta, 10 s fechada) deu 0; depois de reiniciar, ciclos de 1,5 a 4 s derrubaram na segunda parada pulada em 3 de 3 | `pid` único nos dois cenários, ou, se caiu, o Safari volta sozinho (#432) e a página termina os ciclos sem erro |
| **E6** | Modo câmera lenta e câmera rápida da Câmera | toques no modo; `faulted`, eventos `falhou`, `pid` | Quedas: 12 eventos `falhou` em 70 s, motivo "saída física sem papel conhecido", `faulted=true` preso; Formato: a saída "Preview" só desse modo | nenhum `falhou`, `faulted=false`, mesmo `pid` (#431) |
| **E7** | Troca de câmera sem congelar nem cair | 4 trocas frontal/traseira e 4 trocas 1x/2x; `pid`, `faulted`; imagem de teste visível na prévia | Reação, "Troca de câmera": 4 ciclos sem queda na Câmera; TikTok: a primeira troca derrubou o serviço de mídia; Quedas: frontal abre 1 contexto, traseira 2 | sem queda; a imagem muda de cena e não congela (#440) |
| **E8** | A injeção volta depois de o USB sumir | `idevice_id -l` no Mac durante o teste, e a mensagem "A transmissão USB ainda não está preparada" no Nova | Quedas: o iPhone saiu do USB por 16 e 40 s; na segunda vez o serviço religou sozinho | o Nova religa sozinho quando o aparelho volta (#432). Não provoque o sumiço: registre-o só se ele acontecer sozinho |
| **E9** | Durante a recuperação o app recebe imagem válida | vídeo gravado ou prévia na hora da queda: nenhum quadro preto por falha | não medida nas pesquisas (nenhuma tinha recuperação) | a última imagem boa até a volta (#432) |

### Frente F1: ritmo do vídeo (#433)

| Código | O que medir | Ferramenta | Linha de base | Passa quando |
|---|---|---|---|---|
| **F1a** | Quadros por segundo do arquivo | `ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames,r_frame_rate,width,height:format=duration -of default=nw=1 video.mov` e `nb_read_frames` ÷ `duration` | Dados: 11,2 (traseira) e 11,7 (traseira 2x) com a injeção; 30,0 (traseira) e 29,97 (frontal) sem. Quedas: 13,3 a 13,5 em 15 s com orçamento de 1 a 6, 30,1 com a câmera real | cerca de 30 por segundo (#433) |
| **F1b** | O ritmo se mantém com a fonte variando | repetir a gravação com a fonte a 15 e a 30 quadros por segundo | Quedas: com fonte a 15, 13,5 por segundo, igual | os dois dão o mesmo ritmo (#433) |
| **F1c** | Maior intervalo entre quadros | `ffprobe -v error -select_streams v:0 -show_entries frame=pts_time -of csv=p=0 video.mov \| awk 'NR>1{d=$1-p; if(d>m)m=d} {p=$1} END{print m}'` | Quedas: 83 a 91 ms com injeção; 33 ms com a câmera real | sem travada: perto de 33 ms |

### Frente F2: EXIF da foto (#434)

| Código | O que medir | Ferramenta | Linha de base | Passa quando |
|---|---|---|---|---|
| **F2a** | Os 14 campos de exposição e lente | `swift "$FERRAMENTAS/ler-exif.swift" foto.heic \| cut -d= -f1 \| sort > chaves.txt` e `comm -23 antes.txt depois.txt` (as chaves que a foto real tem e a injetada não) | Dados, "Resposta curta" e "Foto": `{Exif}` 31 chaves sem injeção e 17 com; faltam `ExposureTime`, `FNumber`, `ISOSpeedRatings`, `BrightnessValue`, `ApertureValue`, `ShutterSpeedValue`, `ExposureProgram`, `ExposureMode`, `ExposureBiasValue`, `FocalLength`, `FocalLenIn35mmFilm`, `LensSpecification`, `SubjectArea`, `WhiteBalance` (e `DigitalZoomRatio` no 2x) | os 14 campos aparecem, com valores plausíveis e coerentes entre si (#434) |
| **F2b** | `MeteringMode` e `LensModel` | a mesma saída: `{Exif}.MeteringMode` e `{Exif}.LensModel` | Dados: `MeteringMode` 1 com injeção, 5 sem; `LensModel` "iPhone 8 Plus back camera" com, "iPhone 8 Plus back dual camera 3.99mm f/1.8" sem; frontal sem injeção: "iPhone 8 Plus front camera 2.87mm f/2.2" | o modelo da lente bate com a câmera e a lente em uso (#434) |
| **F2c** | MakerNote da Apple | contagem das chaves `{MakerApple}.*` | Dados: 34 chaves sem injeção, 16 com (faltam 18) | as 18 chaves voltam (#434) |
| **F2d** | Sem regressão da identidade | `{TIFF}.Make`, `Model`, `Software`, `HostComputer`, `DateTime`, `Orientation`; `{Exif}.DateTimeOriginal`, `OffsetTime`; tamanho e espaço de cor | Dados: iguais ao real (Apple, iPhone 8 Plus, 16.7.16, 4032×3024, Display P3, orientação 6, fuso do aparelho) | continuam iguais ao real (#434) |

### Frente F3: etiquetas de cor e trilha de metadados do vídeo (#435)

| Código | O que medir | Ferramenta | Linha de base | Passa quando |
|---|---|---|---|---|
| **F3a** | Etiquetas de cor | `ffprobe -v error -select_streams v:0 -show_entries stream=color_space,color_transfer,color_primaries,color_range,pix_fmt,codec_name,profile -of default=nw=1 video.mov` | Dados, "Vídeo": real `bt709`/`bt709`/`bt709`, faixa limitada; injetado matriz `smpte170m`, primárias `smpte432`, transferência `bt709` | iguais às do vídeo real do mesmo modo (#435) |
| **F3b** | Trilha de metadados por quadro | `ffprobe -v error -show_entries stream=index,codec_type,codec_tag_string -of csv=p=0 video.mov \| grep -c mebx` | Dados: 3 trilhas `mebx` sem injeção (uma com um item por quadro), 1 com | a trilha por quadro sai (#435) |
| **F3c** | Chaves de identidade | `ffprobe -v error -show_entries format_tags -of default=nw=1 video.mov \| grep -i com.apple.quicktime` | Dados: `make`, `model`, `software`, `creationdate` com fuso, posição e precisão horizontal, iguais com e sem injeção | continuam iguais (#435) |

### Frente F4: som no tempo (#436)

| Código | O que medir | Ferramenta | Linha de base | Passa quando |
|---|---|---|---|---|
| **F4a** | Atraso entre o quadro branco e o tom | `atraso_imagem_som video.mov`, a função definida em "Conferir as ferramentas" de `roteiro-preparo-e-restauracao.md` (acha as piscadas pelo salto de luminância e os tons pelo nível de som, e pareia cada piscada com o tom mais próximo) | Som, "O que o arquivo da Câmera mostra": 0,48 a 0,56 s, o som depois da imagem (0,52, 0,48, 0,56 e 0,54 s em quatro piscadas) | atraso bem abaixo de 0,5 s (#436; o ticket não fixa o número) |
| **F4b** | Formato do som | `ffprobe -v error -select_streams a:0 -show_entries stream=codec_name,profile,sample_rate,channels,bit_rate -of default=nw=1 video.mov` | Som: AAC-LC, 44,1 kHz, mono; 15,4 kbps com injeção (outros: 15,6 e 8,9), 89 a 95 kbps sem | AAC-LC, 44,1 kHz, mono (#436) |
| **F4c** | Frequência e duração do tom | `ffmpeg -loglevel error -ss <início do tom> -t 0.15 -i video.mov -vn -ac 1 -ar 44100 -f s16le - \| python3 -I "$FERRAMENTAS/frequencia-do-tom.py" 44100` | Som: 1000 Hz, 0,20 s (0,15 s no primeiro) | 1000 Hz, sem metade nem dobro (a primeira tentativa da pesquisa deu 500 Hz por um erro de formato no serviço de teste) |
| **F4d** | Pacotes trocados | `audioReplaced`, `audioDropped`, `audioFetchFailures` no vigia, antes e depois da gravação | Som: 372 pacotes em 8 s (43 por segundo), 0 descartados, 0 falhas | `audioReplaced` sobe no ritmo do AAC e os outros dois ficam em 0 |

### Frente F5: GPS e fuso (#437)

| Código | O que medir | Ferramenta | Linha de base | Passa quando |
|---|---|---|---|---|
| **F5a** | Aviso de coordenadas que não batem com o país da proxy | tela do Nova com a proxy salva de um país e o GPS simulado de outro | não medida nas pesquisas (Dados só mediu o ponto, não o aviso) | o Nova avisa (#437) |
| **F5b** | O fuso volta ao real ao desligar o GPS simulado | `no_iphone date +%z` antes, com o ponto simulado ligado e depois de desligar (espere alguns minutos) | Dados, "Com o GPS simulado": o fuso mudou sozinho para o do ponto em segundos e **ficou** depois do `idevicesetlocation reset`, por mais de 4 min | o fuso do aparelho volta ao real (#437) |
| **F5c** | A foto e o app continuam geomarcando | `swift "$FERRAMENTAS/ler-exif.swift" foto.heic \| grep '^{GPS}'` (conte as chaves; **não copie os valores**); no Safari, `getCurrentPosition` | Dados: 12 campos `GPS*` com o ponto simulado (sem altitude); 14 com o GPS real; Safari: precisão 5 m; altitude, rumo e velocidade nulos | continua geomarcando com a localização simulada (#437) |

Para ligar e desligar o ponto, use o que o Nova usa (`idevicesetlocation`; `idevicesetlocation reset` desliga).

### Frente F6: tamanho, cor, rotação e frontal (#438)

| Código | O que medir | Ferramenta | Linha de base | Passa quando |
|---|---|---|---|---|
| **F6a** | Tamanho da foto e do vídeo por modo e câmera | `ler-exif.swift` (em `$FERRAMENTAS`) (`PixelWidth`, `PixelHeight`, `Orientation`) e `ffprobe` (`width`, `height`, `side_data rotation`) | Formato, tabela da Câmera: foto traseira 4032×3024, frontal 3088×2320; vídeo 1920×1080 nas duas, rotação 90°; foto em modo Vídeo 3520×1980 (traseira) e 3840×2160 (frontal). Dados: a foto injetada sai 4032×3024 também na frontal | o tamanho que o modo e a câmera pedem (#438) |
| **F6b** | A foto frontal e o vídeo frontal com a injeção ligada | tirar e gravar; conferir o arquivo novo na biblioteca (`no_iphone ls -t /var/mobile/Media/DCIM/*APPLE/ \| head -5`), `pid` e `faulted` | Dados, "Frontal repetida (ticket #423)", e Quedas, "Completando a medição (ticket #423)": foto sem arquivo novo (2 de 2); vídeo derrubou o serviço de mídia no primeiro toque (2 de 2) e saiu truncado (5 e 16 quadros) | os dois arquivos saem inteiros e sem queda (#438) |
| **F6c** | A imagem preenche o quadro, sem cortar topo e base e sem espelhar o que não deveria | olhar a foto da figura de teste 9:16 com um "F" e as letras ESQ e DIR | Dados: corte para 3:4 (perde cerca de 25% de altura); Formato: a prévia da frontal é espelhada, o vídeo frontal salvo não | topo e base à vista; "F" na posição certa |
| **F6d** | Safari e Instagram recebem o formato e a rotação que pedem | Safari: `pagina-de-prova.html` (modo `ciclos`) mostra largura, altura e quadros por segundo recebidos; Instagram: buffer no registro do pacote `+medicao3` | Formato: Safari pede 480×640 (retrato) com 640×480 `420f` sem girar; Instagram recebe 720×1280 já girado; TikTok 720×1280 `420f` sRGB/601; WhatsApp 1080×1920 `420v` sRGB/709 | a resolução nunca é incongruente com o que o app pede (#438) |

### Frente F7: som ambiente (#439)

| Código | O que medir | Ferramenta | Linha de base | Passa quando |
|---|---|---|---|---|
| **F7a** | A gravação da Câmera sem fonte de som sai com ambiente, não com silêncio digital | desligar o som da fonte, gravar 10 s, `ffmpeg -i video.mov -vn -af volumedetect -f null -` e `astats` | Som: fora dos tons, o som injetado é silêncio (15 kbps); o microfone real de uma sala quieta dá nível médio de 0,003 a 0,005 e 89 a 95 kbps | nível e taxa de bits de ambiente, não silêncio |
| **F7b** | Safari e Instagram gravam o som injetado | Safari: `pagina-de-prova.html` no modo `som` (toque na tela para começar): nível máximo e frequência; Instagram: vídeo de 5 s e `audioReplaced` | Som: Safari, nível máximo 0,004 contra 0,35 do tom, `audioReplaced` parado; Instagram: fila remota de áudio, `audioReplaced` em 0 | a página do Safari acha o tom de 1 kHz com nível perto de 0,35 (com a fonte de tom ligada); o Instagram tem `audioReplaced` subindo |
| **F7c** | O som do TikTok e do WhatsApp | ver "TikTok" e "WhatsApp" | Som, "TikTok e WhatsApp (ticket #423)" | ver abaixo |

### Frente F8: flash, lanterna, foco, exposição, telas coloridas e troca (#440)

| Código | O que medir | Ferramenta | Linha de base | Passa quando |
|---|---|---|---|---|
| **F8a** | A ponte observa os pedidos sem derrubar a injeção | os pedidos no registro de medição do pacote `+medicao3` (`no_iphone cat /var/tmp/obs-graph-bridge-medicao.jsonl`); `pid` e `faulted` no vigia | Reação, "Os métodos do aparelho": 10 métodos observados, 9 chamados, nenhum derrubou a injeção | os pedidos chegam e avisam o Mac a tempo (#440) |
| **F8b** | Flash e lanterna na imagem | foto e vídeo com flash ligado, automático e desligado e com a lanterna acesa; comparar a luminância média de um quadro antes e depois (`ffmpeg -i video.mov -vf signalstats -f null -` e a coluna `YAVG`) | Reação: `torchLevel` vai a 1 e a imagem do Mac não reage | o flash traseiro e a lanterna aparecem na foto e no vídeo (#440) |
| **F8c** | O campo `Flash` do arquivo | `ler-exif.swift` (em `$FERRAMENTAS`), chave `{Exif}.Flash`, 3 fotos por modo | Reação, tabela do campo `Flash`: Sim: 9 sem injeção, 0 com; Automático: 9 sem, 16 com; Não: 16 nas duas | bate com o pedido: disparou ou não disparou (#440) |
| **F8d** | Foco e exposição na imagem | toque para focar, toque longo e a barra de exposição; nitidez do quadro (`ffmpeg -i video.mov -vf "blurdetect" -f null -`) e `YAVG` antes e depois do toque | Reação: cada toque dá 3 chamadas (foco, exposição, viés); a barra dá cerca de 16 chamadas de viés; a imagem injetada não reage | o foco desfoca e refoca; a exposição clareia e escurece (#440) |
| **F8e** | Telas coloridas durante a captura | `pagina-de-prova.html` no modo `cores`, na frontal (`camera=user`) | Reação, "A luz da tela durante a captura": com a câmera real, cada cor sobe o próprio canal em 30 a 38 pontos de 255 (branco: 19 a 22); com a injeção, 0,0 de variação nas 371 amostras | a cor e o tempo de cada janela aparecem no conteúdo injetado (#440) |
| **F8f** | Troca frontal/traseira | ver E7 | Reação, "Troca de câmera e de lente" | outra cena ou ângulo crível, sem congelar |


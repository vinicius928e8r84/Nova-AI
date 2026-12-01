# Som ambiente coerente com o vídeo injetado

Pesquisa do ticket "Pesquisa: som ambiente coerente com o vídeo", do mapa "Câmera do iPhone estável e realista: o mapa até a spec". Feita em 01/12/2026 só com o código do repositório e com fontes da Apple e do WebKit. **O aparelho não foi usado.** O que só o aparelho responde está marcado como "medir" e virou um ticket novo.

## Resposta curta

- **Hoje o som injetado só chega a um tipo de gravação**: a que o próprio sistema da câmera grava num arquivo de filme (é o caso da Câmera do iPhone ao filmar). A ponte troca o áudio ali e em nenhum outro lugar. Nos demais apps o microfone real do iPhone continua valendo, e ele ouve a sala onde o aparelho está, não o vídeo injetado. **Esse é o maior risco de coerência, e ele vem antes de qualquer escolha de som ambiente.**
- **O Safari está fora do caminho do som injetado, pelo código aberto do WebKit**: o microfone pedido por um site entra por uma unidade de áudio do sistema (`VoiceProcessingIO` ou `RemoteIO`), não pelo grafo da câmera onde a ponte atua.
- **Instagram, TikTok e WhatsApp**: apps fechados, sem fonte primária. Só se sabe medindo se o som deles passa pelo ponto que a ponte troca. Há uma medição barata: a ponte já conta quantos pacotes trocou.
- **De onde viria o som ambiente**: de três jeitos, todos do lado do Mac. Dois já existem sem código novo (o som do próprio vídeo e uma trilha de áudio posta na cena); o terceiro (ruído gerado) tem um modelo pronto no Chrome do CAM spoof. Nenhum é difícil. **O difícil é a cobertura (de quais apps o som chega) e a sincronia com a imagem.**
- **Sem som nenhum, a gravação sai com silêncio digital**, que é o que a câmera real nunca faz (sempre há ruído de fundo). Isso já acontece hoje quando o vídeo não tem trilha ou o Mac para de mandar.
- **Ordem sugerida para a spec**: (1) medir quais apps passam pelo ponto da troca; (2) som ambiente de piso (ruído baixo) sempre misturado, para nunca haver silêncio digital; (3) trilha de ambiente por cena, só se alguém provar que serve; (4) cobrir outros caminhos de áudio só se a medição mostrar que um app importante fica de fora.

## O que o som faz hoje, da cena ao app

Caminho: o CAM LIVE mistura o áudio dos itens da cena, manda PCM ao serviço do Mac, que codifica em AAC e o guarda numa fila; a ponte, dentro do `mediaserverd`, busca os pacotes a cada 100 ms e troca, um a um, os pacotes AAC que a gravação de filme está escrevendo.

| Etapa | O que acontece | Fonte no código |
|---|---|---|
| Quem gera som | Só os vídeos e arquivos de áudio que estão na cena, ligados ao mixer. O CAM LIVE **nunca** usa o microfone nem o áudio do computador (regra "inegociável") | `docs/adr/0001-cam-live-so-publica-audio-dos-arquivos-das-cenas.md`, `docs/adr/0101-o-cam-live-nao-silencia-o-elemento-de-midia.md`, `app/dist/cam-live-docas.js:135` |
| Mistura | Uma soma de canais com volume por item, sem limitador; a saída é reduzida a mono e a 16 bits cortando o que passa de 1 | `app/dist/cam-live-audio.js:47-53,349-353` |
| Sem fonte | O mixer continua mandando blocos de zeros enquanto o CAM LIVE transmite: o som sai como silêncio digital, mas sai | `app/dist/cam-live-audio.js:188-196` |
| Codificação | FFmpeg: AAC-LC, 44,1 kHz, mono, 96 kbps, pacotes crus (o cabeçalho ADTS é tirado) | `app/electron/services/cam-live-iphone-codificador.js:5`, `cam-live-iphone-adts.js:50` |
| Fila no Mac | Até 96 pacotes; só serve se o último chegou há menos de 1 s (senão responde 503) | `app/electron/services/cam-live-iphone-midia.js:77-91` |
| Busca na ponte | A cada 100 ms, uma busca por vez, prazo de 0,7 s, só se há menos de 12 pacotes guardados; guarda no máximo 24 | `iphone/camera/Ganchos.m:147-150`, `Audio.m:13-15,56` |
| Troca | Só no `BWQuickTimeMovieFileSinkNode`, só para amostras AAC e só se o grafo foi redirecionado. Cada amostra original dá lugar a um pacote da fila, **mantendo o horário e a descrição de formato da original** | `iphone/camera/Ganchos.m:48`, `Audio.m:116-122,148-181` |
| Fila vazia | Entra um pacote fixo de 4 bytes (silêncio) e conta como "descartado" | `iphone/camera/Audio.m:11,164-167` |
| Ligação | `audioInjection` vai ligado em toda concessão de injeção contínua | `app/electron/services/ios-camera-injecao.js:33` |
| Contadores já expostos | `audioQueued`, `audioReplaced`, `audioDropped`, `audioFetchFailures`, `audioSequence` no estado da ponte | `iphone/camera/Estado.m:27-32` |

## Como cada app trata o microfone com a injeção ligada

**Dito pelo código da ponte**: o único ponto de áudio com gancho é `BWQuickTimeMovieFileSinkNode`, o nó que grava o arquivo de filme. A saída de fila remota (`BWRemoteQueueSinkNode`), que entrega quadros ao app, só é mexida quando a amostra traz a marca `OBSBridge` na porta, ou seja, só a imagem (`iphone/camera/Saidas.m:58-67,89-96`). Amostras de áudio passam sem tocar.

**Dito pela Apple** (documentação de programação, `developer.apple.com/documentation/avfoundation`):

- `AVCaptureMovieFileOutput` grava vídeo e áudio num arquivo QuickTime. Esse é o caminho que o gancho cobre.
- `AVCaptureAudioDataOutput` entrega ao app as amostras de áudio "à medida que são gravadas", por um delegado. Nada na ponte mexe nelas.
- `AVAudioSession.Mode.videoRecording` e `.voiceChat`: o sistema escolhe microfone e processamento (cancelamento de eco e ganho automático só com a unidade de voz) conforme o modo que o app declara. O som real que chega ao app muda de app para app.

**Dito pelo código aberto do WebKit** (`Source/WebCore/platform/mediastream/cocoa/CoreAudioCaptureUnit.cpp`, branch main, lido em 01/12/2026, linhas 76-83): o microfone de um site usa `kAudioUnitSubType_VoiceProcessingIO` e, sem cancelamento de eco, `RemoteIO` no iOS. É uma unidade de áudio, não uma `AVCaptureSession`. Pelo código da ponte, isso **não** passa pelo nó trocado. O Safari recebe o microfone real.

| App | O som que o app grava com a injeção ligada | Base |
|---|---|---|
| Câmera do iPhone, vídeo | Som injetado, **se** a gravação passar pelo nó de filme e o formato casar (ver risco 3) | Código (gancho); não achei registro de prova no aparelho no repositório |
| Câmera do iPhone, foto | Não há som | — |
| Safari, câmera pedida por site | Microfone real | WebKit |
| Instagram, TikTok, WhatsApp | **Medir.** Apps fechados; o que usam para gravar (arquivo de filme, `AVCaptureAudioDataOutput` ou unidade de áudio) não está em fonte primária | — |

## De onde viria o som ambiente

| Caminho | Como entra | Custo | Risco |
|---|---|---|---|
| A. O som do próprio vídeo | Já funciona: o mixer lê a trilha do elemento de vídeo | **Zero de código** | Vídeo sem trilha (comum em vídeo gerado) sai em silêncio digital. Vídeo com música ou fala não combina com "o lugar". Se o vídeo tem som do lugar certo, é o caminho mais coerente (som e imagem nascem juntos) |
| B. Trilha misturada no Mac | Já funciona: item de áudio na cena (mp3, wav, m4a...), com repetição ligada por padrão | **Zero de código**; pequeno se a spec quiser um arquivo de ambiente que o Nova já traga | Soma sem limitador pode estourar (o corte é duro); a emenda do laço pode ser ouvida; o som de outro lugar contradiz a imagem; o dono teria de achar o arquivo |
| C. Gerado | Não existe no CAM LIVE. Existe no Chrome do CAM spoof: o FFmpeg gera 15 s de ruído branco a 0,01 de amplitude (`anoisesrc=a=0.01:c=white:r=48000`) e o Chrome o usa como microfone falso (`app/electron/services/global-spoof-chrome.js:76,165-173`) | **Pequeno**: gerar o mesmo arquivo e pôr como item de áudio fixo e baixo na cena | Ruído branco não parece sala (o de uma sala é mais grave e com variação); o laço de 15 s se repete; serve como **piso** contra o silêncio digital, não como ambiente de verdade |
| D. Chegar a mais apps | Hoje só o nó de filme é trocado. Cobrir `AVCaptureAudioDataOutput` ou unidades de áudio exige gancho novo em outro ponto do sistema | **Grande** | **Alto**: o áudio do sistema é compartilhado com chamadas e outros apps; um gancho errado derruba o áudio do aparelho. Só vale se a medição provar que um dos cinco apps fica de fora |

## Riscos que valem para qualquer caminho

1. **Silêncio digital.** Quando a fila esvazia, a ponte põe o pacote fixo de silêncio (`Audio.m:164-167`). Uma câmera real sempre grava ruído de fundo. Um piso de ruído baixo sempre ligado (caminho C) resolve sem depender do vídeo.
2. **Sincronia com a imagem.** O som passa por FFmpeg, uma fila e uma busca a cada 100 ms; a imagem vem por outro relógio. A fila guarda até 24 pacotes (cerca de 0,56 s de áudio a 1024 amostras por pacote em 44,1 kHz). **Não há medida do atraso entre som e imagem**: medir.
3. **Formato.** A troca mantém a descrição de formato da amostra original (o formato que a câmera ia gravar) e põe um pacote AAC-LC mono de 44,1 kHz. Se o formato original for outro (por exemplo estéreo ou 48 kHz), o arquivo pode tocar errado. Também a troca é de um pacote por amostra, sem lista de pacotes. **Não há registro no repositório do formato que a gravação real pede**: medir.
4. **Ritmo.** A ponte gasta um pacote por amostra de gravação, no ritmo do app; o Mac produz no ritmo do relógio de áudio dele. Se os ritmos diferirem, a fila ou esvazia (silêncio) ou enche (descarta os mais velhos, corte audível).
5. **Regra do CAM LIVE.** Uma decisão antiga e "inegociável" diz que nada que o dono não pôs na cena pode sair. Um som ambiente automático (caminho C) mexe nessa regra: a spec precisa dizer que o ambiente é um item da cena (visível e com volume) e não uma entrada escondida.

## O que só o aparelho responde

1. Por qual caminho cada um dos cinco apps grava ou transmite o áudio e se o contador `audioReplaced` sobe com a injeção ligada.
2. O formato de áudio que a gravação da Câmera pede (taxa, canais) e se o arquivo gravado toca sem distorção.
3. O atraso entre som e imagem no arquivo gravado.
4. O que o microfone real entrega nos apps que a ponte não troca (se há som da sala).

Isso virou o ticket "Pesquisa: o que cada app grava de som com a injeção ligada".

## Fontes

- Código do repositório: caminhos e linhas na tabela acima (estado da branch `main` em 01/12/2026).
- Apple: `developer.apple.com/documentation/avfoundation/avcapturemoviefileoutput`, `.../avcaptureaudiodataoutput`, `.../avcaptureaudiodataoutputsamplebufferdelegate`; `developer.apple.com/documentation/avfaudio/avaudiosession/mode-swift.struct/videorecording` e `/voicechat`.
- WebKit: `Source/WebCore/platform/mediastream/cocoa/CoreAudioCaptureUnit.cpp` e `CoreAudioCaptureSource.cpp` (a fonte usa `AVAudioSessionCaptureDeviceManager` só para listar aparelhos de entrada).
- **Sem fonte primária**: Instagram, TikTok e WhatsApp.

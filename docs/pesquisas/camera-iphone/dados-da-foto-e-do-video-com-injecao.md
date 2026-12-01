# O que a foto e o vídeo carregam com a injeção ligada

Pesquisa do ticket "Pesquisa: o que a foto e o vídeo carregam com a injeção ligada", do mapa "Câmera do iPhone estável e realista: o mapa até a spec". Pergunta: com a injeção ligada no iPhone 8 Plus, que dados a foto e o vídeo da Câmera trazem, em que diferem dos de uma foto e um vídeo com a injeção desligada, e o que o GPS simulado do Nova coloca neles.

Medido em 01/12/2026 no iPhone 8 Plus de prova (iOS 16.7.16), com a variante só de leitura do pacote de teste (`0.1-41+medicao1`) e a injeção do Nova ligada por um serviço de teste que mandava uma imagem fixa de 720×1280 e som. Os arquivos foram tirados do aparelho e abertos no Mac com o leitor de imagens do sistema (ImageIO), com um leitor de EXIF de 40 linhas e com `ffprobe`. Valores de localização não foram copiados.

**Não medido: a leitura de `isSimulatedBySoftware` (exige instalar um app de prova) e a mídia que sai do Safari e do Instagram. A foto e o vídeo na frontal com a injeção ligada falham (repetidos no ticket #423, ver a seção "Frontal repetida").** TikTok e WhatsApp foram medidos depois, na seção "TikTok e WhatsApp (ticket #423)". O GPS simulado pelo Nova foi medido (seção própria), com a mesma ferramenta que o Nova usa.

## Resposta curta

- **A foto com a injeção perde 14 campos de exposição e lente.** Faltam `ExposureTime`, `FNumber`, `ISOSpeedRatings`, `BrightnessValue`, `ApertureValue`, `ShutterSpeedValue`, `ExposureProgram`, `ExposureMode`, `ExposureBiasValue`, `FocalLength`, `FocalLenIn35mmFilm`, `LensSpecification`, `SubjectArea` e `WhiteBalance` (e `DigitalZoomRatio` no 2x). `MeteringMode` vira 1 (era 5) e o `LensModel` vira "iPhone 8 Plus back camera" (o real é "iPhone 8 Plus back dual camera 3.99mm f/1.8"). Do `MakerNote` da Apple somem 18 de 34 chaves, e o `LensModel` perde "dual" e as medidas da lente.
- **A explicação mais provável é simples** (casa campo a campo, não foi provada): o sistema escreve o EXIF a partir do dicionário que cada amostra carrega. A amostra real do sensor traz mais de cem chaves (120 na que li) (exposição, ganho, foco, balanço de branco, ruído, lente); a amostra injetada traz só `PortType` e `SynchronizedStreamsIsMaster` (e `ExifOrientation` na foto). O sistema escreve o que tem e deixa o resto de fora.
- **Marca, modelo, versão do iOS, `HostComputer`, horário local com fuso, subsegundos, tamanho 4032×3024, espaço de cor Display P3, orientação e `Flash` saem iguais** aos de uma foto real.
- **A Câmera geomarca igual com a injeção**: os 14 campos de GPS que a foto real leva (latitude, longitude, altitude, velocidade, direção, direção de destino, erro horizontal, data) saem iguais com a injeção ligada. A localização vem do sistema, não da ponte. Em HEIC do iOS 16 **não há hora UTC do GPS** (só a data), então a conta "hora UTC mais fuso = hora local" não dá para fazer neste aparelho.
- **O vídeo com a injeção mantém as chaves `com.apple.quicktime`** (marca, modelo, versão, data de criação com fuso, posição e precisão), mas **muda o resto**: 11 a 12 quadros por segundo (real: 30), etiquetas de cor `smpte170m/smpte432/bt709` (real: `bt709` nas três) e **perde a trilha de metadados por quadro** (3 trilhas de metadados viram 1).
- **O som do vídeo entra** (ver pesquisa do som), no mesmo formato do real (AAC-LC, 44,1 kHz, mono), mas com taxa de bits de 9 a 16 kbps contra 89 a 95 kbps do real.
- **A foto frontal com a injeção não foi salva** (um pedido e uma amostra de 4032×3024 entregue, nenhum arquivo) e o vídeo frontal saiu com 15 quadros em 0,67 s e 1,9 s de som. Causa não provada; uma pista: a amostra tem o tamanho fixo da traseira, e a saída frontal pede 3088×2320.

## Foto: com a injeção desligada e ligada

Traseira, modo Foto, 1x e 2x (arquivos HEIC). Contagem de chaves de cada grupo no arquivo.

| Grupo | Desligada | Ligada | O que muda |
|---|---|---|---|
| `{Exif}` | 31 (32 no 2x) | 17 | somem os 14 campos de exposição e lente acima; `MeteringMode` 5 vira 1; `LensModel` perde "dual" e a distância focal |
| `{TIFF}` | 11 | 11 | igual: `Make` Apple, `Model` iPhone 8 Plus, `Software` 16.7.16, `HostComputer` iPhone 8 Plus, `DateTime`, `Orientation` 6 |
| `{GPS}` | 14 | 14 | igual (a localização vem do sistema) |
| `{MakerApple}` | 34 | 16 | somem 18 chaves |
| Imagem | 4032×3024, Display P3, 8 bits | igual | igual |
| Horário | `DateTimeOriginal`, `OffsetTime` com o fuso do aparelho, subsegundos | igual | igual |

- No 2x, a foto desligada saiu com a mesma lente grande-angular e `DigitalZoomRatio` 2 (a causa provável é a sala escura: o sistema recortou a grande-angular). O `LensModel` do 2x ligado é o mesmo do 1x ligado. A foto da teleobjetiva real não foi vista.
- **Frontal desligada** (único arquivo frontal): 3088×2320, `LensModel` "iPhone 8 Plus front camera 2.87mm f/2.2", `FocalLength` 2,87, `FNumber` 2,2 e os mesmos grupos de campos da traseira (30 chaves em `{Exif}`). Ligada: sem arquivo.
- A imagem injetada sai inteira em retrato 3024×4032 (orientação 6) e **cortada para 3:4**: a figura de teste 9:16 perde o topo e a base (cerca de 25% de altura). Não sai espelhada.

## Vídeo: com a injeção desligada e ligada

| Item | Desligada | Ligada |
|---|---|---|
| Quadro | HEVC Main 1920×1080, rotação 90° | igual |
| Quadros por segundo | 30,0 (traseira), 29,97 (frontal) | 11,2 (traseira), 11,7 (traseira 2x); frontal 15 quadros em 0,67 s |
| Cor | `bt709`, `bt709`, `bt709`, faixa limitada | matriz `smpte170m`, primárias `smpte432` (P3), transferência `bt709` |
| Som | AAC-LC, 44,1 kHz, mono, 89 a 95 kbps | AAC-LC, 44,1 kHz, mono, 9 a 16 kbps (o som injetado é quase silêncio entre os tons) |
| Taxa de bits do vídeo | 7,7 a 7,8 Mbps | 0,26 a 0,30 Mbps (imagem parada, poucos quadros) |
| Chaves `com.apple.quicktime` | `make` Apple, `model` iPhone 8 Plus, `software` 16.7.16, `creationdate` com o fuso do aparelho, posição e precisão horizontal | iguais |
| Trilhas de metadados (`mebx`) | 3, uma com um item por quadro | 1 (sem a de quadros) |

## Com o GPS simulado pelo Nova

Ponto simulado com `idevicesetlocation` (o serviço do Xcode, o mesmo comando do Nova), uma foto traseira com a injeção desligada e outra com ela ligada.

| Item | Resultado |
|---|---|
| A Câmera geomarca | sim, nas duas fotos |
| Campos `GPS*` | 12 (a foto com o GPS real tinha 14): latitude, longitude e refs, erro horizontal 5, velocidade 0, direção e direção de destino (da bússola real), data. **Sem altitude** (e sem a ref) |
| Hora UTC do GPS | ausente, como na foto real |
| Fuso do aparelho | **mudou sozinho para o fuso do ponto simulado** (Europe/Lisbon) em segundos, pelo ajuste automático de fuso do iOS, sem o ajudante `nova-locale` |
| Horário da foto | `DateTimeOriginal` na hora local do ponto e `OffsetTime*` = `Z` (UTC no inverno de Lisboa), com a injeção desligada e ligada. O ImageIO não mostra o `Z`; o leitor de EXIF mostra |
| Safari, `getCurrentPosition` | precisão 5 m; altitude, precisão de altitude, rumo e velocidade nulos |
| Depois de `idevicesetlocation reset` (o que o Nova faz) | a foto seguinte saiu **sem GPS**; o fuso **ficou** no do ponto simulado (continuou Lisboa por pelo menos 4 minutos, até eu refazer o link) e o widget do Clima também. Foi preciso refazer o link do fuso à mão |

- Com o ajuste automático ligado, a coerência de horário com o ponto simulado vem de graça; o que o Nova não faz é **voltar o fuso** depois do `reset`.
- A localização simulada sai com cara própria: sem altitude na foto; no Safari, também sem rumo e sem velocidade; erro fixo de 5 m. Um site ou app pode usar isso para desconfiar, além da `isSimulatedBySoftware`. A leitura do Safari com o GPS real não foi feita, então a comparação do que o site vê fica em aberto.

## O que a amostra carrega

| | Amostra real (traseira, prévia) | Amostra injetada |
|---|---|---|
| Dicionário `MetadataDictionary` | mais de cem chaves: `ExposureTime`, `Fnumber`, `FocalLength`, `ISOSpeedRating`, `BrightnessValue`, `AWB*`, `AE*`, `AF*`, `FocusActuatorMoving`, `LuxLevel`, `SNR`, `CurrentFrameRate`, `PortType` e outras | `PortType` e `SynchronizedStreamsIsMaster`; a foto leva também `ExifOrientation` |
| Anexos de cor do buffer | primárias, transferência e matriz | os mesmos três, **mais** um espaço de cor "Display P3" (ICC) que a real não leva |
| Pedido de foto (`BWStillImageCaptureSettings`) | `captureFlags` 8192, `captureType` 5 (traseira) ou 4 (frontal), portas, escala 1 | igual: o pedido chega ao sistema como veio |

## TikTok e WhatsApp (ticket #423)

Medido em 01/12/2026 no mesmo aparelho, com a variante só de leitura `0.1-41+medicao3`. Nada foi publicado, enviado ou postado: os arquivos foram copiados da pasta do próprio app antes de descartar a foto ou o clipe na tela do app. Os valores abaixo são dos arquivos que cada app gera; a Câmera é a única que passa pelo nó de arquivo de filme que a ponte troca, então os dois apps gravam por conta própria a partir das amostras que recebem.

| Item | TikTok, injeção desligada | WhatsApp, injeção desligada |
|---|---|---|
| Vídeo (arquivo) | HEVC 1080×1920, `yuv420p`, 30 quadros (217 em 7,24 s), 4,7 Mbps, 709/709/709, **sem marca de rotação** | HEVC Main 1080×1920, 30 quadros (189 em 6,3 s), 7,6 Mbps, 709/709/709 |
| Som (arquivo) | AAC **estéreo** 44,1 kHz, cerca de 97 kbps | AAC-LC **mono** 48 kHz, cerca de 63 kbps |
| Contêiner | `qt` (QuickTime); só `creation_time` com a data em UTC e três chaves do próprio app | `mp42`; só `creation_time` |
| Chaves do sistema (`make`, `model`, `software`, posição) | não: no lugar, a chave `com.apple.quicktime.description` do app traz um texto com `userDevice` "iPhone10,2" (o modelo do 8 Plus) e `userSystem` "16.7.16" (a versão do iOS), mais um identificador de 32 caracteres hexadecimais em `copyright` | não há |
| Foto | JPEG 1080×1920, sRGB, orientação 1, 292 KB; **sem EXIF de câmera** (só o tamanho) | não analisada: o arquivo some quando se cancela a tela de envio |

- **Com a injeção ligada**: no TikTok a foto saiu JPEG **540×960**, sRGB, 49 KB (metade em cada lado do tamanho de 1080×1920 sem a injeção) com a imagem de teste espelhada; o clipe não foi gravado (ver o documento das quedas). No WhatsApp a foto passou pelo caminho sintético da ponte (uma amostra de 4032×3024, `420f`, P3/601 entregue ao sistema) mas o arquivo não foi analisado, e o **vídeo não foi salvo**: o app mostra "No se pudo guardar el video".
- O texto do TikTok no vídeo (modelo e versão do iOS) vem do sistema por outra rota e não muda com a injeção; já o que a câmera entrega ao TikTok (720×1280 `420f`) é o que a injeção alimenta. Para a spec, o TikTok e o WhatsApp não carregam nenhum dado de lente, exposição ou posição no arquivo, então a perda dos 14 campos de exposição da Câmera não se aplica a eles.
- O TikTok guarda a foto e o clipe numa pasta de rascunhos dentro do próprio app (uma pasta por captura, com a foto, o clipe, o primeiro quadro e a capa), que ficou no aparelho mesmo depois de tocar em "Descartar". O WhatsApp guarda numa pasta temporária e apaga ao cancelar.

## Frontal repetida (ticket #423)

Câmera, frontal, injeção ligada, repetida duas vezes com a variante `medicao3` (a medição acima foi uma vez):
- **Foto**: 2 tentativas, 2 pedidos de foto, 2 conclusões sintéticas, a miniatura da Câmera mostrou a imagem de teste, e **nenhum arquivo de foto novo** na biblioteca (na segunda tentativa a biblioteca tinha 45 arquivos e a única novidade depois da foto e do vídeo foi o vídeo).
- **Vídeo**: o primeiro toque em gravar derrubou o serviço de mídia (ver o documento das quedas); o toque seguinte gravou e o arquivo saiu quando saí do app: HEVC 1920×1080, `smpte170m/smpte432/bt709`, **16 quadros em 0,67 s** (5 quadros em 0,33 s na primeira vez) contra 1,9 s de áudio AAC-LC 44,1 kHz mono, e um aviso de "POC duplicado" no `ffmpeg`. O vídeo **não está espelhado**, embora a prévia da frontal na Câmera esteja.

## O que ficou sem medir

- **`isSimulatedBySoftware`**: ver acima; exige um app de prova pequeno; a regra do mapa é não instalar nada além do pacote de teste, então não foi feito.
- Mídia que sai do Safari (`<input capture>` e câmera pedida por site) e do Instagram.
- O arquivo da foto do WhatsApp (some ao cancelar), o clipe do TikTok com a injeção ligada e a mídia dos dois apps com o GPS simulado.
- A causa da foto e do vídeo frontais com a injeção ligada (só o sintoma foi repetido), foto da teleobjetiva real e vídeo em câmera lenta.

## Fontes

- Medidas: ImageIO e leitor de EXIF sobre os arquivos HEIC; `ffprobe` sobre os MOV; registro do pacote de teste (amostras e pedidos de foto).
- Código: `iphone/camera/Quadros.m`, `Foto.m`, `Saidas.m`.
- Pesquisa anterior: `docs/pesquisas/camera-iphone/dados-da-foto-e-do-video.md` (branch `research/dados-da-foto-e-do-video`), que listou o que medir.

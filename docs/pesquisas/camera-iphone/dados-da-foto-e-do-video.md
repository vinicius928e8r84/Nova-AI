# Dados da foto e do vídeo coerentes com o aparelho, o GPS e a proxy

Pesquisa do ticket "Pesquisa: dados da foto e do vídeo coerentes com o aparelho, o GPS e a proxy", do mapa "Câmera do iPhone estável e realista: o mapa até a spec". Feita em 01/12/2026 só com o código do repositório, fontes da Apple, o código aberto do `libimobiledevice` e fotos reais do iPhone 8 Plus de domínio público ou licença livre. **O aparelho não foi usado.** O que só o aparelho responde está marcado como "medir" e virou um ticket novo.

## Resposta curta

- **Foto real do iPhone 8 Plus**: leva mais de 40 campos (marca, modelo, lente, exposição, horário com fuso e, se a localização estiver ligada, GPS com altitude, velocidade, direção e erro). Lista e valores reais abaixo, tirados de arquivos de verdade.
- **O que sai hoje com a injeção** não se sabe sem o aparelho. O código mostra só isto: a amostra injetada leva apenas o tipo de porta e o carimbo de horário do relógio do aparelho; **não leva exposição, ISO, brilho nem distância focal**. Se a foto final herda esses campos da câmera real que segue ligada por baixo, ou se saem vazios ou com padrão, só se vê abrindo um arquivo tirado com a injeção ligada.
- **Ao salvar a proxy, o Nova aplica o GPS**, não só a proxy: pergunta o IP de saída ao iPhone, geolocaliza esse IP, manda as coordenadas ao aparelho e troca o fuso. Mas **nada compara as coordenadas com o país da proxy**: com coordenadas digitadas à mão a tela usa as digitadas e não avisa de nada.
- **O modelo simulado não chega aos apps**: o filtro do pacote do modelo carrega só no app Ajustes (`Preferences`). Todo outro app, e a câmera, vê o modelo real. Hoje, então, os dados da foto são coerentes com o aparelho **real** (8 Plus) e só o Ajustes mostra outro modelo. O LEIA-ME do pacote diz o contrário ("filtro vazio, todos os processos"); vale o código.
- **O GPS do Nova é o mesmo serviço do Xcode** (`com.apple.dt.simulatelocation`), e a Apple descreve uma marca (`isSimulatedBySoftware`) que um app pode ler para recusar localização simulada. Só manda latitude e longitude: sem altitude, velocidade, direção nem erro, e sempre o mesmo ponto. Isso é o risco maior de coerência da localização, mais que o aviso de país.
- **Ordem sugerida para a spec**: (1) medir foto e vídeo com a injeção ligada; (2) aviso de coordenadas fora do país da proxy; (3) fixar o que a câmera mostra como "o aparelho" (real, 8 Plus) até alguém decidir o contrário; (4) só depois mexer em campos da foto.

## O que uma foto real do iPhone 8 Plus leva

Fontes: três fotos reais do iPhone 8 Plus no Wikimedia Commons, abertas por mim com um leitor de EXIF de 60 linhas (Python, só a biblioteca padrão): "A mobility device used by a hunter during the hunt. (6f337dda-4460-4a6c-8c36-1887fcadb486).JPG" (domínio público, iOS 15.6.1, traseira grande-angular, sem GPS), "2018-1130-internet-archive-visit-by-wikimedians-02.jpg" (iOS 12.1, teleobjetiva, com GPS) e "20190819 Fo Guang Shan Buddha Museum, Kaohsiung, Taiwan.jpg" (iOS 12.4, grande-angular, com GPS). Mais os metadados de 52 fotos da categoria "Taken with iPhone 8 Plus" para contar quais campos aparecem com que frequência. Coordenadas não foram copiadas.

| Grupo | Campos (valor visto) |
|---|---|
| Identidade | `Make` = `Apple`; `Model` = `iPhone 8 Plus`; `Software` = versão do iOS (`15.6.1`, `12.4`); `HostComputer` = `iPhone 8 Plus` (só do iOS 15 em diante) |
| Lente | `LensMake` = `Apple`; `LensModel` = `iPhone 8 Plus back dual camera 3.99mm f/1.8` (grande-angular) ou `... back dual camera 6.6mm f/2.8` (teleobjetiva); `LensSpecification` = 3,99 a 6,6 mm, f/1,8 a f/2,8; `FocalLength` = 3,99 ou 6,6 mm; `FocalLengthIn35mmFilm` = 28 ou 57 |
| Exposição | `ExposureTime` (1/1412, 1/889, 1/120, 1/60), `FNumber` (1,8 ou 2,8), `ISOSpeedRatings` (20 a 1000 nos exemplos), `ShutterSpeedValue`, `ApertureValue`, `BrightnessValue`, `ExposureBiasValue` = 0, `ExposureProgram` = 2, `ExposureMode`, `MeteringMode` = 3 ou 5, `Flash` = 16 ou 24, `SubjectArea`, `WhiteBalance`, `SceneType`, `SceneCaptureType`, `SensingMethod` |
| Horário | `DateTime`, `DateTimeOriginal`, `DateTimeDigitized` (hora local do aparelho); `SubSecTime*` (3 dígitos); `OffsetTime`, `OffsetTimeOriginal`, `OffsetTimeDigitized` (por exemplo `-05:00`, só do iOS 15 em diante) |
| Imagem | `PixelXDimension` × `PixelYDimension` = 4032 × 3024; `ColorSpace` = 65535 (sem calibração, cor ampla); `Orientation`; `MakerNote` da Apple |
| GPS (só com localização ligada, 21 de 52 fotos têm latitude) | `GPSLatitude`/`Ref`, `GPSLongitude`/`Ref`, `GPSAltitude`/`Ref`, `GPSTimeStamp` e `GPSDateStamp` (hora UTC), `GPSSpeed`/`Ref` (K), `GPSImgDirection`/`Ref` (T), `GPSDestBearing`/`Ref`, `GPSHPositioningError` (65 e 32 nos exemplos) |

**A regra de coerência que dá para checar com um arquivo**: hora UTC do GPS + `OffsetTimeOriginal` = `DateTimeOriginal`. Na foto de Taiwan: GPS 03:25:54 UTC, hora local 11:25:55, ou seja, +08:00. Na foto de 2018 com teleobjetiva: GPS 20:38:43 UTC, hora local 12:38:48, ou seja, −08:00. Se o fuso do aparelho não bate com o país do ponto, esta conta denuncia.

**O que a Apple diz** (`developer.apple.com/documentation`): a saída de foto escreve sozinha a orientação e as propriedades EXIF da câmera, e o app só pode sobrescrever ou acrescentar chaves de `CGImageProperties` (`AVCapturePhotoSettings.metadata`). Ou seja, **quem escreve os campos da câmera é o sistema; o app (Instagram, TikTok, WhatsApp) não os inventa**. Para filme, a Apple define as chaves `quickTimeMetadataMake`, `Model`, `Software`, `CreationDate` e `LocationISO6709` (`AVMetadataIdentifier`), e a saída de filme aceita acrescentar itens em `AVCaptureMovieFileOutput.metadata`.

**Vídeo: o que não consegui.** Não achei arquivo de vídeo real do 8 Plus aberto. Os nomes dos campos vêm da Apple (acima); o texto exato de cada valor (formato do horário com fuso, da posição ISO 6709, da precisão) e se a Câmera os grava em cada app: medir.

**Não achei fonte primária** de quais campos Instagram, TikTok e WhatsApp mantêm ou apagam ao enviar a mídia (são apps fechados). Para o que o app lê na hora (quadro, rótulo da câmera, localização), o aparelho é a única fonte.

## O que a injeção entrega hoje

| Item | O que o código faz | Fonte |
|---|---|---|
| Campos da amostra | A amostra injetada só leva `PortType`, `SynchronizedStreamsIsMaster` e `LastPortType` = `PortTypeBack`. Sem exposição, ISO, brilho, distância focal, matriz da câmera | `iphone/camera/Quadros.m:201-208` |
| Horário | O carimbo é o relógio do aparelho (`CMClockGetHostTimeClock`), a duração é 1/fps. Ou seja, o horário do arquivo é o do iPhone, não o do Mac | `iphone/camera/Quadros.m:214,308` |
| Foto | A amostra injetada recebe de volta a configuração do pedido de foto do app (`BWStillImageCaptureSettings`) e segue pelos nós reais do sistema (máquina do tempo, coordenador e GNR, os nomes que a ponte já usa). O desvio troca o tipo de porta do pedido para a traseira | `iphone/camera/Quadros.m:289-296`, `iphone/camera/Foto.m:187-199` |
| Quem escreve o EXIF | Fica dentro do sistema depois desses nós; a ponte só vive no `mediaserverd` (filtro do pacote) e **não mexe em nenhum campo de foto** | `iphone/camera/OBSGraphBridge.plist`; nenhuma ocorrência de `Exif`, `LensModel` ou `GPS` em `iphone/camera/*.m` |
| Lente e zoom | A saída é sempre a traseira (grande-angular, 28 mm). Um zoom de 2x da Câmera usa a teleobjetiva real no 8 Plus (57 mm, f/2,8, `LensModel` diferente); a ponte não distingue | `Quadros.m:206`; ficha SP768 da Apple: "Telephoto: ƒ/2.8 aperture, 2x optical zoom" |
| Frontal | Também sai com rótulo de traseira (já na pesquisa da imagem). A frontal real é de 7 MP, f/2,2, com lente própria; o EXIF dela não foi aberto nesta pesquisa | `Quadros.m:206`; ficha SP768 |

**O que não dá para saber lendo**: se `ExposureTime`, `ISOSpeedRatings`, `BrightnessValue`, `FocalLength` e `LensModel` saem certos (o sistema os põe a partir do sensor real, que pode continuar ligado), vazios ou com valor de padrão; se o `GPS*` aparece; se `Software` e `HostComputer` batem com a versão do iOS. Todos viram a lista "medir" abaixo.

## O que o Nova faz hoje ao salvar a proxy

O botão **Salvar** da proxy (`pSaveProxy`, no pacote da interface; o bundle não tem fonte, o script é `interface/controle-do-celular/localizacao-pela-proxy/`):

1. Manda a proxy ao iPhone (`iphone:proxy:set`, `novaproxy proxy set`).
2. Chama `pGeoApply`: pergunta o IP de saída ao iPhone (`novaproxy proxy check`), geolocaliza o IP (`ipwho.is`: cidade, país, latitude, longitude, fuso) e, se o iPhone não responder, consulta a geo pela proxy do Mac (`app/electron/services/celular-gps.js:32-72`, `geo-proxy.js:133-160`).
3. Aplica o GPS: monta a imagem de desenvolvedor e roda `idevicesetlocation -- <lat> <lon>`; espera o fuso mudar (`celular-gps.js:97-125`).
4. Troca o fuso do aparelho pelo ajudante `nova-locale` (liga o link `/var/db/timezone/localtime` ao fuso novo, `iphone/idioma/helper/nova-locale.sh:242-303`, `app/electron/services/iphone-fuso.js:74-84`). Se o ajudante não estiver instalado, a tela mostra "idioma: helper não instalado" e o GPS fica com o fuso antigo.
5. Mostra "✓ GPS em <cidade> / <país> (IP …) · fuso …".

No botão **Salvar** da Identidade (os cinco passos), as coordenadas digitadas **vencem**: só se latitude e longitude estiverem vazias é que ele puxa da proxy. Foi o caso que o dono viu (Lahore com saída em Santiago).

**Aviso quando as coordenadas não batem com o país: não existe.** Busca por comparação de coordenadas, distância ou país no app e no bundle não achou nada; os dois fluxos só leem `countryCode` para escolher o idioma. O erro antigo do `pymobiledevice3` fora de `~/.local/bin` já está resolvido na `main` (`tool-paths.js:129-131` procura nessa pasta).

**O GPS aplicado é o do Xcode.** `idevicesetlocation` fala com `com.apple.dt.simulatelocation` e envia só duas cadeias, latitude e longitude (`tools/idevicesetlocation.c`, `libimobiledevice`, linhas 40 e 176-196). A Apple documenta que `CLLocation.sourceInformation.isSimulatedBySoftware` fica verdadeiro quando o sistema gera a localização por simulação no aparelho (a Apple cita os arquivos GPX do Xcode) e que um app pode recusar essas localizações. Duas consequências a medir: um app que olhe a marca vê "simulado"; e a foto geomarcada sai sem altitude, velocidade, direção e erro reais, sempre do mesmo ponto, que é o ponto que o serviço de geolocalização dá ao IP (costuma ser o centro de uma cidade ou de um provedor), não um ponto de rua.

**Modelo.** Pacote do modelo: `iphone/modelo/NovaModel.plist` filtra `Preferences` (commit `28e6b5d`, 06/11: "para não injetar em todo processo"). O LEIA-ME do mesmo pacote ainda diz "filtro vazio, todos os processos". Com o filtro de hoje, a câmera e os apps veem `iPhone 8 Plus`; o EXIF também diz `iPhone 8 Plus`. Se a decisão for "a câmera segue o modelo simulado", cada modelo pede marca, modelo, `LensModel` (texto e milímetros próprios), `FocalLength`, tamanho da foto e versão do iOS: isso só existe para o 8 Plus nesta pesquisa.

## Diferenças, custo e risco

Custo: P = um ticket pequeno, M = médio, G = grande. "Onde": Mac (Nova), interface (patch do bundle), ponte (iPhone).

| # | Diferença | Onde | Custo | Risco | Nota |
|---|---|---|---|---|---|
| 1 | Não se sabe o que a foto e o vídeo trazem com a injeção ligada | aparelho | P | baixo | Ticket novo de medição (abaixo). Decide se há trabalho nos itens 5 e 6 |
| 2 | Nada avisa quando as coordenadas não batem com a proxy | Mac e interface | P a M | baixo | O Nova já tem a latitude, a longitude e o país do IP de saída. O jeito mais barato é a distância entre as coordenadas e o ponto do IP (sem serviço novo), com um limite em quilômetros; o IP é impreciso (cidade ou provedor), então o limite precisa de folga, por exemplo algumas centenas de km. Dizer o país exige uma tabela de fronteiras (arquivo de ~200 KB) ou um serviço de geocodificação inversa: mais caro. A interface não tem fonte: o aviso é um patch do bundle, ou a resposta do Mac traz o aviso e o patch só o mostra |
| 3 | O GPS é fixo, só latitude e longitude, marcado como simulado | Mac | M | alto | Variação pequena de ponto (jitter de metros) tira o "mesmo ponto sempre", mas **não** tira a marca de simulação, que é do sistema. Não há conserto pelo Nova para a marca (o serviço é o do Xcode); só medir quais apps a leem. Para o vídeo e a foto da Câmera da Apple, o que importa é se ela geomarca com localização simulada |
| 4 | Fuso e horário dependem do ajudante `nova-locale` estar instalado | Mac | P | baixo | Sem ele, o GPS muda e o fuso não: a conta "UTC do GPS + offset = hora local" falha. Hoje a tela só mostra um aviso solto |
| 5 | Campos da lente e da exposição podem sair com valor de padrão ou do sensor real, não do que a imagem mostra | ponte | M a G | alto | Só depois da medição. Escrever campos de EXIF não cabe na ponte de hoje (ela só vive no `mediaserverd`, sem nenhum gancho de foto); o caminho alternativo é por dentro do app (um gancho no processo de cada app), grande e frágil |
| 6 | Zoom 2x e frontal saem com lente de grande-angular | ponte | M | médio | Ligado à pesquisa da frontal e dos formatos por app (ticket já aberto) |
| 7 | O modelo simulado só existe no Ajustes | decisão | — | — | Decidir se a câmera deve seguir o modelo simulado ou ficar no 8 Plus real. Recomendo ficar no real: cada modelo novo é uma tabela de campos a medir e só o 8 Plus está provado no aparelho |

## O que ficou sem resposta (medir)

Tudo no iPhone 8 Plus, com a Câmera (foto e vídeo, traseira e frontal, com e sem zoom 2x), com a injeção ligada e desligada, abrindo os arquivos no Mac; e a prova do GPS:

1. EXIF da foto da Câmera com a injeção ligada: `ExposureTime`, `ISOSpeedRatings`, `BrightnessValue`, `FocalLength`, `FocalLengthIn35mmFilm`, `LensModel`, `Software`, `HostComputer`, `DateTimeOriginal` e `OffsetTime*`, e se algum campo falta em relação à foto com a injeção desligada.
2. Metadados do vídeo da Câmera (`com.apple.quicktime.*`: marca, modelo, versão, data de criação com fuso, posição, precisão) com a injeção ligada e desligada.
3. Com GPS simulado pelo Nova: a Câmera geomarca a foto? Quais campos `GPS*` saem (altitude, velocidade, direção, erro, data e hora UTC)? Bate com o fuso?
4. Se algum dos cinco apps, ao tirar foto ou gravar, expõe o que lê (Safari pelo `<input capture>` e pela câmera pedida por site; Instagram, TikTok e WhatsApp na mídia que sai do app, se der para ver).
5. Se um app de prova pequeno vê `isSimulatedBySoftware` verdadeiro com o GPS do Nova (a Apple documenta; falta confirmar no iOS 16 do aparelho).

## Fontes

- Código: `iphone/camera/Quadros.m`, `Foto.m`, `Saidas.m`, `OBSGraphBridge.plist`; `iphone/modelo/NovaModel.plist`, `README.md`, `Tweak.m`; `iphone/idioma/helper/nova-locale.sh`; `app/electron/services/celular-gps.js`, `geo-proxy.js`, `iphone-proxy.js`, `iphone-fuso.js`, `physicalMobileService.js`, `tool-paths.js`; `app/electron/main.celular.js`; `interface/controle-do-celular/localizacao-pela-proxy/README.md`; bundle `app/dist/assets/index-Dun7lr2S.js` (`pSaveProxy`, `pGeoApply`, botão Salvar da Identidade). Histórico: `git log -S` no filtro do `NovaModel.plist` (commit `28e6b5d`).
- Apple, fichas técnicas: `https://support.apple.com/kb/SP768` (iPhone 8 Plus: grande-angular f/1,8, teleobjetiva f/2,8, zoom óptico 2x, frontal 7 MP f/2,2, "Photo geotagging", HEIF e JPEG, vídeo HEVC e H.264).
- Apple, documentação: `AVCapturePhotoSettings.metadata`, `AVCaptureMovieFileOutput.metadata`, `AVMetadataIdentifier.quickTimeMetadataMake`, `Model`, `Software`, `CreationDate`, `LocationISO6709`, `CLLocationSourceInformation`, `CLLocation.sourceInformation`, `CLLocationSourceInformation.isSimulatedBySoftware`, `CGImageProperties` (`kCGImagePropertyGPSDictionary`, `kCGImagePropertyGPSHPositioningError`, `kCGImagePropertyExifLensModel`, `kCGImagePropertyExifLensSpecification`, `kCGImagePropertyExifOffsetTimeOriginal`), todas em `https://developer.apple.com/documentation/...`.
- `libimobiledevice`: `https://github.com/libimobiledevice/libimobiledevice/blob/master/tools/idevicesetlocation.c`.
- Fotos reais: Wikimedia Commons, arquivos citados acima e a categoria "Taken with iPhone 8 Plus" (`https://commons.wikimedia.org/wiki/Category:Taken_with_iPhone_8_Plus`).

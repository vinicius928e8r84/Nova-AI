# O que o aparelho faz com flash, lanterna, foco, exposição e troca com a injeção ligada

Pesquisa do ticket "Pesquisa: o que o aparelho faz hoje com flash, lanterna, foco, exposição e troca nos cinco apps", do mapa "Câmera do iPhone estável e realista: o mapa até a spec". Pergunta: com a injeção ligada no iPhone 8 Plus, o que o aparelho faz quando o app pede flash, lanterna, foco, exposição e troca de câmera, e algum desses pedidos derruba a injeção.

Medido em 01/12/2026 no iPhone 8 Plus de prova (iOS 16.7.16), com variantes só de leitura do pacote de teste (`0.1-41+medicao2` e `+medicao3`: ganchos que chamam o original primeiro e só depois registram o pedido) e a injeção do Nova ligada por um serviço de teste. **Só a Câmera e o Safari foram medidos. TikTok e WhatsApp não estão instalados; no Instagram não houve pedido de foco, flash ou lanterna.**

## Resposta curta

- **Os pedidos chegam ao aparelho de verdade com a injeção ligada.** Dos dez métodos do dispositivo da câmera que a variante observa, nove foram chamados (o foco manual a Câmera não usa), todos devolveram sucesso e, para foco, exposição e flash, com os mesmos argumentos da injeção desligada. A lanterna só foi medida com a injeção ligada.
- **Nenhum pedido derrubou a injeção.** Em toques de foco, toque longo (trava), barra de exposição, três modos de flash em foto e lanterna em vídeo, e em 4 trocas frontal/traseira e 4 trocas 1x/2x, o estado da ponte ficou sem marca de falha, sem limite de contextos, sem falha de commit e com o mesmo processo do serviço de mídia.
- **Lanterna**: o pedido de ligar chega e o `torchLevel` do dispositivo vai a 1; a imagem do Mac não reage. O LED não foi visto, só o estado do dispositivo.
- **Flash da foto**: o pedido chega, mas **o modo automático não dispara** (o dispositivo não avalia a cena, `isFlashScene` fica "NO") e **a foto salva com flash ligado traz `Flash` = 0** (0 = não disparou; a frontal desligada traz 9, disparou).
- **Foco e exposição**: cada toque vira três chamadas (foco, exposição, viés de exposição); a barra de exposição vira cerca de 16 chamadas de viés. O que o app mostra de volta (quadrado de foco, `isAdjustingFocus`) não foi medido.
- **Safari**: não oferece lanterna, zoom nem balanço de branco; `applyConstraints` com lanterna e zoom resolve sem erro e sem efeito, com a injeção desligada e ligada.
- **Troca**: 4 ciclos frontal/traseira não derrubaram nada; a frontal abre com 1 contexto e a traseira com 2. Os contadores não se mexem com 1x/2x. O que **falha** é a foto e o vídeo na frontal com a injeção ligada (pesquisa dos dados da foto e do vídeo), e o sistema registrou uma vez "Timed out waiting for the capture graph to stop" na gravação frontal.
- **Quase tudo pode ficar como está** (reação 1 da pesquisa anterior, com prova). Há onde observar os pedidos (reação 3) e a medição dela já funciona; as reações 5 e 6 (mexer na imagem) têm de onde partir; o flash da foto (reação 4) pede o metadado de flash na amostra.

## Os métodos do aparelho (item 6)

Nomes lidos com `class_copyMethodList` em 635 classes `BW*`/`FigCapture*` do `mediaserverd`. Os que falam de lanterna, flash, foco e exposição, na classe `BWFigVideoCaptureDevice` (o dispositivo), e a assinatura:

| Método | Para quê | Observado |
|---|---|---|
| `setTorchLevel:` (float) | liga e apaga a lanterna; o máximo do float liga | sim |
| `setMaxTorchLevel:` (float) | teto da lanterna (o sistema manda 1 ao abrir a câmera) | sim |
| `setAutomaticallyAdjustsTorch:` (BOOL) | lanterna automática | sim |
| `setStillImageSceneMonitoringFlashMode:hdrMode:qualityPrioritization:digitalFlashMode:` (4 inteiros) | modo de flash da foto: 0 desligado, 1 ligado, 2 automático | sim |
| `setAutoFlashEnabled:error:` (BOOL) | automático ligado ou não | sim |
| `setFocusModeAutoWithRect:restrictToRect:continuous:smooth:...` (retângulo e flags) | foco por área | sim |
| `setFocusModeManualWithLensPosition:requestID:` | foco manual | sim (não chamado) |
| `setExposureModeAutoWithRect:` | exposição por área | sim |
| `setExposureModeLocked` | trava da exposição | sim |
| `setExposureTargetBias:requestID:` (float) | viés de exposição | sim |
| `torchLevel`, `exposureDuration`, `exposureTargetOffset`, `isFlashScene`, `hasFlash` | leituras do estado | lidas a cada pedido |

Também existem `BWRemoteQueueSinkNode.cameraSupportsFlash` e `BWPhotoEncoderNode.cameraSupportsFlash`, e o monitor de sessão do sistema distingue "lanterna de terceiros" (`forThirdPartyTorch`). A pergunta de onde observar os pedidos tem resposta: no dispositivo, com assinatura fixa por versão do iOS.

## O que cada pedido fez

Câmera, traseira. Foco, exposição e flash foram medidos com a injeção desligada e ligada, com as mesmas chamadas e argumentos; a lanterna só com a ligada.

| Pedido do app | Chamadas ao dispositivo | Leitura do dispositivo depois |
|---|---|---|
| Abrir a câmera | foco contínuo (área 0,55×0,44 no centro), exposição (0,9×0,9), viés 0, lanterna 0, flash automático desligado | `isFlashScene` "NO" ao abrir |
| Toque para focar | `setFocusModeAutoWithRect` (área 0,19×0,25 em torno do toque, contínuo desligado), `setExposureModeAutoWithRect` (0,35×0,47), `setExposureTargetBias` 0 | igual desligada e ligada |
| Toque longo (travar AE/AF) | as três acima e `setExposureModeLocked` | |
| Arrastar a barra de exposição | cerca de 16 `setExposureTargetBias`, de 0 a 0,31 | |
| Lanterna ligada (vídeo) | `setTorchLevel` com o máximo, depois foco suave e contínuo | `torchLevel` 1 (ligada) |
| Flash Sim, foto | modo de flash 1 (e HDR 0) | pedido de foto com `captureFlags` 0 e `captureType` 2 |
| Flash Automático, foto | modo 2 e `setAutoFlashEnabled` ligado | desligada, sala escura: `isFlashScene` "YES", `captureFlags` 0 e `captureType` 2 (disparou). Ligada: "NO", `captureFlags` 8192 e `captureType` 1 (não disparou) |
| Flash Não, foto | modo 0 | ligada: `captureFlags` 8192 e `captureType` 1 |

**Campo `Flash` do arquivo salvo.**

| Modo | Desligada | Ligada |
|---|---|---|
| Sim | 9 | 0 |
| Automático (sala escura) | 9 | 16 |
| Não | 16 | 16 |

Traseira, 3 fotos por célula, os 3 valores iguais em todas. Valores do campo: 9 = disparou, 16 = desligado e não disparou, 0 = não disparou. Como mediu: pacote original `0.1-41`, Câmera em Foto, traseira 1x, sala escura, 01/12/2026, 18 fotos (9 sem a injeção e 9 com); o `Flash` foi lido do EXIF do arquivo salvo com o ImageIO, depois de escolher o modo no menu do raio. Com a injeção o arquivo também sai sem os campos de exposição (tempo, ISO e brilho); sem ela, o tempo foi de 1/4 s com ISO 1250 sem flash e de 1/12 s com ISO 100 com flash.

Frontal, desligada: flash Sim deu `Flash` 9 e Não deu 16, com o mesmo modo de flash nas chamadas (1 e 0). Frontal ligada não foi medida para flash (a foto frontal não salva com a injeção).

## Safari

- `getCapabilities()` da traseira e da frontal, com a injeção desligada e ligada: só `aspectRatio`, `deviceId`, `facingMode`, `frameRate` (1 a 60), `height` e `width`. **Sem lanterna, zoom, balanço de branco ou distância de foco.**
- `applyConstraints({advanced:[{torch:true}]})` e com zoom 2: resolvem sem erro; `getSettings()` não ganha o campo. O pedido não foi visto no dispositivo: a variante usada nas páginas do Safari ainda não tinha os ganchos de lanterna.

## Troca de câmera e de lente (Câmera, injeção ligada)

| Cenário | Resultado |
|---|---|
| 4 ciclos frontal/traseira | `faulted` falso, 0 falhas de commit, 0 limite de contextos, mesmo processo do serviço de mídia; cada troca abre um grafo e fecha o anterior |
| Contextos | frontal 1, traseira 2 (dois nós de lente) |
| 4 trocas 1x/2x | nenhuma mudança nos contadores: o grafo não é refeito |
| Paradas puladas | 0 na Câmera (o original recebe a parada) |

- Ficou sem medir: dez trocas por app (foram quatro, por um pedido de menos carga no aparelho, que caiu do USB mais de uma vez), a troca por `facingMode` no Safari e no Instagram, se a imagem congela depois da troca e qual contexto é o mestre depois dela.
- Na gravação de vídeo frontal com a injeção ligada, o serviço de mídia gravou um relatório "Timed out waiting for the capture graph to stop" (o grafo não parou a tempo). É a mesma família da pesquisa das quedas.

## O que isto diz das reações da pesquisa anterior

| # | Reação | Veredito com a medição |
|---|---|---|
| 1 | Deixar como está | **Vale com prova**: nada cai com os pedidos |
| 2 | Listar os métodos | feita (tabela acima) |
| 3 | Gancho só de observação | **funciona**: dez ganchos chamam o original e registram; nenhuma queda nos testes; a assinatura é checada antes |
| 4 | Flash da foto coerente | falta: com flash ligado o arquivo traz `Flash` 0 e o automático nunca dispara; o metadado de flash provavelmente vem da amostra, que a injeção não preenche |
| 5 | Lanterna e exposição na imagem | há onde se apoiar: `setTorchLevel` e `setExposureTargetBias` com valor |
| 6 | Foco na imagem | há onde se apoiar: `setFocusModeAutoWithRect` traz a área; o fim do ajuste não foi achado |
| 7 | Troca sem congelar | a frontal e a traseira abrem sem queda; o que falha é foto e vídeo na frontal |

## O que não foi medido

- TikTok e WhatsApp (apps ausentes) e os pedidos de foco, flash e lanterna no Instagram.
- O que o app recebe de volta: `isTorchAvailable`, `isAdjustingFocus`, `isFlashEnabled`, o quadrado de foco. Exige um app de prova, fora da regra do mapa.
- Se o LED da lanterna e do flash realmente acende (visto só pelo estado do dispositivo).
- Dez trocas por app e a imagem depois da troca.
- Lanterna e flash na frontal com a injeção ligada.

## Fontes

- Medidas: registro do pacote de teste no aparelho (pedidos ao dispositivo, pedidos de foto, estado da ponte), ImageIO sobre as fotos, página de teste no Safari.
- Código: `iphone/camera/Ganchos.m` (tabela de ganchos), `Foto.m`, `Quadros.m`.
- Pesquisa anterior: `docs/pesquisas/camera-iphone/reacao-a-flash-foco-e-troca.md` (branch `research/reacao-a-flash-foco-e-troca`).

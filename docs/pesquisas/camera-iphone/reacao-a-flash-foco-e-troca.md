# A câmera reage como real a flash, lanterna, foco, exposição e troca

Pesquisa do ticket "Pesquisa: a câmera reage como real a flash, lanterna, foco, exposição e troca", do mapa "Câmera do iPhone estável e realista: o mapa até a spec". Feita em 01/12/2026 só com o código do repositório, os registros de decisão (`docs/adr/`) e fontes da Apple e do WebKit. **O aparelho não foi usado.** O que só o aparelho responde está marcado como "medir" e virou um ticket novo.

## Resposta curta

- **A ponte não sabe que esses pedidos existem.** Nenhum arquivo de `iphone/camera/*.m` fala de lanterna, flash, foco, exposição ou zoom (a busca por `torch`, `flash`, `focus`, `exposure`, `lens` e `zoom` não acha nada). A ponte só troca o que sai do nó físico da câmera: prévia, foto, gravação e metadados. O resto passa pelo caminho original do sistema.
- **Por isso, hoje, o pedido chega ao aparelho de verdade e a imagem não reage.** A lanterna provavelmente acende o LED e a imagem não clareia; o toque de foco e de exposição não muda nada na imagem que vem do Mac. Isso é leitura do código; **nenhum dos cinco apps foi observado**. É o ticket novo.
- **O que a câmera real mostra** vem em dois tipos de sinal: o que o app lê do aparelho (propriedades como `isAdjustingFocus` e `torchMode`, e o `isFlashEnabled` da foto) e o que aparece na imagem (mais claro com a lanterna, nitidez que muda ao focar). O primeiro vem do aparelho e já é coerente; o segundo falta.
- **Quase tudo pode ficar como está.** Dar reação à imagem custa um gancho novo dentro do `mediaserverd`, que já caiu por exceção solta (SIGABRT, `docs/adr/0050`), mais um filtro no relógio de 30 quadros por segundo. Não achei prova de que algum dos cinco apps compare a imagem antes e depois de um desses pedidos.
- **A troca de câmera é o único pedido que é, antes de tudo, de estabilidade.** O código tem duas armadilhas ainda sem medida: o contexto que não é o mestre do grafo nunca produz imagem, e a marca de falha da ponte nunca é limpa. Entra na medição das quedas, que já tem o cenário "trocar frontal e traseira".
- **Ordem sugerida para a spec**: (1) troca, dentro da estabilidade; (2) flash da foto, junto com os dados da foto (outro ticket do mapa); (3) provar no aparelho o que acontece com lanterna, foco e exposição; (4) reação na imagem só se alguém provar que algum app olha.

## O que a ponte faz hoje (e o que não faz)

| Item | O que o código mostra | Fonte |
|---|---|---|
| Ganchos | 22 ganchos no `mediaserverd`, todos no grafo de captura (nó físico, nós de foto, compressor, fila remota, início, parada e `commit` do grafo) e na preparação de foto do dispositivo e do fluxo. Nenhum em lanterna, foco, exposição ou flash | `iphone/camera/Ganchos.m:47-70` |
| Nó físico | O início e a parada do nó físico são suprimidos; ele nunca liga o hardware de imagem. As três saídas dele (prévia, foto, metadados) são trocadas por fontes de software | `CicloDoGrafo.m:83-109`, `Grafo.m:258-288`, `docs/adr/0051` |
| Preparação da foto | Com `photoPrepareBypass` ligado (a injeção contínua liga), a preparação do dispositivo para a foto não roda: a resposta sai em 100 ms. A preparação do fluxo roda a original e depois guarda o pedido | `Foto.m:67-86`, `Foto.m:154-160`, `ios-camera-injecao.js:31` |
| Ajustes da foto | Só o resumo `settingsID`, `captureFlags`, `captureType` e as portas dos fluxos vai para o arquivo de estado. O que cada flag quer dizer não está no código | `Foto.m:90-119` |
| Amostra de foto | Leva só os ajustes do pedido e o dicionário `PortType` e `SynchronizedStreamsIsMaster`; nada de flash, exposição ou foco | `Quadros.m:201-207`, `Quadros.m:289-296` |
| Rótulo da câmera | `LastPortType` sai sempre `PortTypeBack`; `PortType` do pedido de foto é trocado para a traseira | `Quadros.m:206`, `Foto.m:187-195`, `docs/adr/0053` |
| Contextos | Um contexto por nó físico, no máximo quatro; o quinto liga `g_faulted`, que nunca mais é desligado enquanto o `mediaserverd` vive. Só o primeiro contexto de cada grafo é o mestre | `Grafo.m:28-46`, `Quadros.m:392`, `docs/adr/0052`, `docs/adr/0054` |
| Falha | Com `g_faulted`, a concessão é inválida: a ponte para de trocar e o Mac mostra "Bridge não está pronto" (`!state.faulted`). Só reiniciar o serviço de mídia limpa | `Controle.m:20`, `ios-camera.js:36`, `cam-live-iphone.js:22` |

## O que a câmera real faz e o que cada app lê

**Dito pela documentação da Apple** (`developer.apple.com/documentation/avfoundation`):

- **Lanterna.** `hasTorch` diz se há luz; `isTorchAvailable` pode virar falso (a Apple cita o aparelho esquentando). `torchMode` e `setTorchModeOn(level:)` pedem `lockForConfiguration()`; o segundo devolve falso se o nível passa do máximo do momento.
- **Flash da foto.** Vem de `AVCapturePhotoSettings.flashMode`, que tem de estar em `supportedFlashModes`. No modo automático só se sabe se disparou no `isFlashEnabled` das configurações resolvidas, entregues ao app na captura. Com o aparelho quente o flash some, e `supportedFlashModes` continua dizendo que existe.
- **Foco e exposição.** Definir o ponto de interesse não inicia nada: é preciso mudar também `focusMode` ou `exposureMode`. O ponto vai de {0,0} a {1,1}. `isAdjustingFocus` e `isAdjustingExposure` mudam durante o ajuste e são observáveis; `lensPosition` e `exposureTargetOffset` também. O app que quer o aviso de "cena mudou" liga `isSubjectAreaChangeMonitoringEnabled` e escuta `subjectAreaDidChangeNotification`.
- **Troca.** `position` diz frontal ou traseira. A sessão troca de entrada entre `beginConfiguration()` e `commitConfiguration()`. Uma queda do serviço chega ao app por `runtimeErrorNotification`; `wasInterruptedNotification` traz o motivo (por exemplo, câmera em uso por outro cliente).
- **Configuração é do dispositivo.** A Apple descreve o `lockForConfiguration()` como acesso exclusivo às propriedades do dispositivo e avisa que segurá-lo sem necessidade pode piorar a captura em outros apps que dividem o dispositivo. Isso é coerente com a leitura do código (os pedidos não passam pela troca de fonte da ponte), mas a Apple não diz qual processo atende cada chamada; é parte do que se mede.

**Dito pelo código aberto do WebKit** (`AVVideoCaptureSource.mm`, branch main, lido em 01/12/2026), o que o Safari faz quando um site pede a câmera:

- Um site pode pedir **lanterna** (`torch`, via `setTorchModeOnWithLevel` no dispositivo, linhas 1178-1205), **zoom** e **balanço de branco**; as capacidades só aparecem se o dispositivo as tem (`hasTorch`, linhas 582 e 633).
- O WebKit **não pede foco nem exposição**: `focusMode`, `exposureMode` e `PointOfInterest` não aparecem no arquivo. Só expõe a distância mínima de foco, para leitura (linhas 619-623). Para o Safari, o item "foco" é só aparência.
- Mudar o formato ou o zoom pode **apagar a lanterna**; o WebKit a liga de novo de forma assíncrona (linhas 994-1000). Ou seja, o que o site vê é o estado do dispositivo, e o app é quem corrige.
- Foto de site: `fillLightMode` vira `flashMode` só se estiver em `supportedFlashModes` (linhas 743-748).
- Cada fonte do WebKit é presa a um único dispositivo (`m_device`, linha 290). **Trocar de frontal para traseira num site é abrir outra fonte**, não mexer na mesma.

**Dito pela Apple, ficha do iPhone 8 Plus** (`support.apple.com/kb/SP768`): câmeras traseiras de 12 MP grande-angular e teleobjetiva, flash LED True Tone com Slow Sync, autofoco contínuo no vídeo, frontal de 7 MP com Retina Flash. Ou seja, **no 8 Plus a "troca" tem três lados**: frontal, traseira e a troca entre as duas lentes traseiras (1x e 2x). O código dos testes já trata `PortTypeTele` (`iphone/camera/test/foto_test.m:110`).

**Não achei fonte primária** do Instagram, TikTok e WhatsApp (apps fechados). O que eles pedem só se sabe medindo.

## O que acontece hoje, pedido a pedido

"Pelo código" quer dizer que li o caminho e não vi nada que trate o pedido. "Medir" quer dizer que depende do comportamento do aparelho.

| Pedido | Câmera real | Hoje, pelo código | O que falta saber |
|---|---|---|---|
| **Lanterna** | LED acende; imagem clareia; `torchMode` muda | Nada na ponte. O pedido vai ao dispositivo real; o LED provavelmente acende e a imagem do Mac não muda | Medir: o LED acende com o nó físico parado? Algum app lê `isTorchAvailable` ou compara a imagem? |
| **Flash da foto** | Flash dispara; foto mais clara; metadados dizem "flash disparou"; `isFlashEnabled` verdadeiro | A preparação do dispositivo (a que carregaria o flash) é pulada com `photoPrepareBypass`; a do fluxo roda a original. A foto sai com a imagem do Mac, sem metadado de flash | Medir: o `captureFlags` muda com flash ligado ou desligado? Qual `isFlashEnabled` o app recebe? A foto salva tem o campo de flash? |
| **Foco (toque e "respiração")** | `isAdjustingFocus` sobe e desce; a imagem desfoca e volta; no 8 Plus o autofoco contínuo anda sozinho | Nada. Sem nó físico ligado, o ajuste provavelmente não acontece e a imagem do Mac nunca desfoca | Medir: `isAdjustingFocus` sobe? O app mostra o quadrado de foco e o tira na hora? |
| **Exposição** | Toque ou barra muda o brilho; `isAdjustingExposure` e `exposureTargetOffset` mudam | Nada: o brilho é o do Mac | Medir: o mesmo do foco; e se algum app lê `exposureTargetOffset` ou o ISO |
| **Troca frontal/traseira/lente** | Fonte nova; imagem muda; frontal espelhada (decisão do app) | Cada nó físico novo vira um contexto. Se o grafo já tem um contexto, o novo **não é o mestre e não produz imagem** (`Quadros.m:392`). Se a parada do grafo não vem, os contextos se acumulam até quatro e a ponte se desliga (`g_faulted`) | Medir: o app Câmera cria um grafo por câmera ou um grafo com as duas? Quantos contextos sobram depois de dez trocas? A imagem congela? |

## Reações possíveis, custo e risco

Custo: P = um ticket pequeno, M = médio, G = grande. Risco segue o histórico da própria ponte: uma exceção solta dentro do `mediaserverd` reinicia o serviço (`docs/adr/0050`, `0054`); a ponte já se protege checando a assinatura do método antes de trocá-lo e segurando exceções com `@try`.

| # | Reação | Onde | Custo | Risco | Nota |
|---|---|---|---|---|---|
| 1 | **Deixar como está** e só provar no aparelho que nada cai | nada | 0 | nenhum | As propriedades que o app lê (lanterna, `isAdjusting*`) vêm do aparelho e já são coerentes entre si. O que falha é só a imagem |
| 2 | **Listar os métodos** do dispositivo e do fluxo que falam de lanterna, foco, exposição e flash (`class_copyMethodList`) | ponte, no pacote de teste | P | baixo | Só lê nomes. Diz se existe um ponto para observar os pedidos antes de qualquer reação |
| 3 | **Gancho só de observação** nesses métodos: chama o original primeiro, depois conta | ponte | P | baixo a médio | Cada gancho novo é um ponto onde um nome ou uma assinatura diferente numa versão do iOS vira queda. Marcado como não essencial, como os de foto, para não derrubar a ponte |
| 4 | **Flash da foto**: o campo de flash e a marca "disparou" coerentes com o pedido | ponte e Mac | M | médio | Mexe nos metadados da foto, que é o assunto do ticket "Pesquisa: dados da foto e do vídeo coerentes com o aparelho, o GPS e a proxy". Resolver junto |
| 5 | **Lanterna e exposição na imagem**: ganho de brilho (filtro do Core Image) quando o pedido chega | ponte | M | médio | Precisa da reação 3 (saber que o pedido veio) e de um filtro a cada quadro, no mesmo relógio que já repete e pula quadros (ticket do formato, diferença 6). Em foto, uma vez por pedido |
| 6 | **Foco na imagem**: leve desfoque e escala por um instante depois do toque | ponte | M a G | médio a alto | Mesmo gancho da 5, mais desfoque e animação por tique. A duração real do ajuste é da câmera; medir antes. Valor incerto |
| 7 | **Troca sem congelar**: dar produção também ao contexto que não é o mestre, ou eleger o mestre pela câmera ativa | ponte | M | alto | Mexe em `masterSource`, que a `docs/adr/0052` fixou para o `BWCrossoverNode` só repassar um fluxo. Só depois da medição das quedas |
| 8 | **Limpar a marca de falha** (`g_faulted`) quando o grafo que a causou acabou | ponte | P | médio | Hoje só reiniciar o serviço de mídia a limpa; a volta automática é decisão do ticket "A volta automática da câmera: só por dentro ou com reinício de último recurso" |
| 9 | **Segunda imagem** do Mac para a outra câmera (frontal diferente da traseira) | Mac e ponte | G | médio | Só vale se o dono quiser que frontal e traseira mostrem coisas diferentes. Decisão do ticket "Quais frentes do realismo entram na spec e em que ordem" |

**Onde se mexe**: 1 e 2 não alteram o fluxo; 3 a 7 e 8 são só da ponte; 4 e 9 também mexem no Mac.

**O que pesa na decisão.** A reação 1 já entrega "a câmera reage como real" para quem só lê as propriedades do dispositivo. As 5 e 6 só valem se algum app comparar imagem antes e depois; não há sinal disso, e cada uma custa um gancho que pode derrubar o serviço. A 7 e a 8 pertencem à estabilidade e aparecem aqui porque a troca de câmera as exige.

## O que ficou sem resposta

Tudo o que depende de o app pedir e do aparelho responder, nos cinco apps: o LED acende com a injeção ligada; o `captureFlags` e o `isFlashEnabled` com flash ligado, desligado e automático, na traseira e na frontal; o `isAdjustingFocus` e o `isAdjustingExposure` depois do toque; os métodos que existem no dispositivo e no fluxo; e o que muda nos contadores (`contextCount`, `graphStops`, `graphStopsSkipped`, `faulted`) a cada troca de câmera e de lente. Virou o ticket novo "Pesquisa: o que o aparelho faz hoje com flash, lanterna, foco, exposição e troca nos cinco apps", bloqueado pela medição das quedas (mesmas sessões, mesmo aparelho) e que passa a bloquear "Quais frentes do realismo entram na spec e em que ordem".

## Fontes

- Código: `iphone/camera/Ganchos.m`, `Grafo.m`, `CicloDoGrafo.m`, `Quadros.m`, `Foto.m`, `Controle.m`, `Estado.m`; `app/electron/services/ios-camera.js`, `ios-camera-injecao.js`, `cam-live-iphone.js`; `iphone/camera/test/foto_test.m`.
- Registros de decisão: `docs/adr/0050`, `0051`, `0052`, `0053`, `0054`; prova planejada da ponte em `docs/pesquisas/nota-10/ponte-da-camera-prova.md` (linha 8, trocar a câmera frontal e a traseira).
- Pesquisa anterior do mapa: `docs/pesquisas/camera-iphone/imagem-no-formato-da-camera.md` (branch `research/imagem-no-formato-da-camera`).
- Apple, AVFoundation (`https://developer.apple.com/documentation/avfoundation/`): `avcapturedevice/hastorch`, `istorchavailable`, `torchmode`, `settorchmodeon(level:)`, `lockforconfiguration()`, `focuspointofinterest`, `isadjustingfocus`, `exposurepointofinterest`, `isadjustingexposure`, `exposuretargetoffset`, `lensposition`, `issubjectareachangemonitoringenabled`, `subjectareadidchangenotification`, `isflashavailable`, `position`; `avcapturephotosettings/flashmode`; `avcaptureresolvedphotosettings/isflashenabled`; `avcapturephotooutput/isflashscene`; `avcapturesession/beginconfiguration()`, `runtimeerrornotification`, `wasinterruptednotification`, `interruptionreason`.
- Apple, ficha técnica do iPhone 8 Plus: `https://support.apple.com/kb/SP768`.
- WebKit: `https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/mediastream/cocoa/AVVideoCaptureSource.mm`.

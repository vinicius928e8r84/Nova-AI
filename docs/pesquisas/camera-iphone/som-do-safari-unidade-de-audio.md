# Onde o Safari captura o som do microfone (unidade de áudio do WebKit)

Pesquisa do ticket #500, parte da frente F7 (#439) da spec #427. Pergunta: em que processo e por qual classe ou função o som do microfone do Safari passa, qual é o formato dele nesse ponto e se a ponte da câmera pode trocar os bytes no lugar, como já faz na fila remota de áudio.

**Esta pesquisa não usou o aparelho.** O pedido proibia o iPhone e o Mac de prova. O que está aqui vem do código-fonte do WebKit (fonte primária) e do código e das medições que o repositório já tem. Tudo o que só o aparelho confirma está marcado como **hipótese** e tem passo no roteiro de verificação. Por isso o critério "ponto de captura identificado, com a evidência do aparelho" **não está cumprido**: está identificado no código e falta a evidência.

## Resposta curta

- **A unidade de áudio é uma unidade de E/S do CoreAudio criada pelo WebKit**, na classe `CoreAudioSharedUnit` (`Source/WebCore/platform/mediastream/mac/CoreAudioSharedUnit.cpp`). Com cancelamento de eco ligado, que é o padrão do `getUserMedia`, é a `VoiceProcessingIO`; com `echoCancellation: false`, no iOS, é a `RemoteIO`.
- **O som sai dessa unidade pela função `AudioUnitRender`**, chamada dentro da função de retorno de entrada do microfone (`microphoneCallback` → `processMicrophoneSamples`). Os bytes caem num `AudioBufferList` do próprio WebKit e daí vão para um anel de memória compartilhada que o processo de página lê.
- **Processo (hipótese forte, falta o aparelho): `com.apple.WebKit.GPU`.** No código desta versão do WebKit a captura de áudio no iOS vai para o processo de GPU por padrão. O processo de página (`com.apple.WebKit.WebContent`) só recebe os quadros prontos.
- **Não passa pelo grafo da câmera.** `mediaserverd`, onde a ponte está carregada, não toca nesse som. É a explicação para o contador `audioReplaced` parado no Safari.
- **Formato: o que é certo e o que não é.** A taxa é a da sessão de áudio (44,1 ou 48 kHz nas medições anteriores). Canais, bits e tamanho do bloco o código não fixa: vêm da unidade e **só se medem no aparelho**.
- **Troca no lugar: viável pelo desenho (hipótese), com um gancho novo em outro processo.** O ponto mais limpo é depois do `AudioUnitRender` e antes de o WebKit ler o buffer: o microfone real nunca sai da função. Exige carregar a ponte em `com.apple.WebKit.GPU` (hoje o filtro só tem `mediaserverd`) e um caminho de dados que não bloqueie a thread de áudio.
- **Recomendação:** não abrir o ticket de implementação ainda. Abrir antes um ticket de **medição** (roteiro abaixo, versão só de leitura do pacote) e decidir com o resultado. Os dois rascunhos estão no fim.

## O que o código do WebKit mostra

Fonte lida: tag `releases/Apple/Safari-16.6-iOS-16.7.2` (commit `fa74de80`, 04/10/2023), a última tag pública do iOS 16.7 no repositório do WebKit. Os dez arquivos citados são idênticos aos da tag `WebKit-7615.3.12.110.2`. O aparelho de prova está no iOS 16.7.16, catorze versões depois, e pode ter correções que a tag não tem; a leitura vale como mapa, e o roteiro confirma cada passo no aparelho.

| Etapa | Onde (arquivo e linha na tag) | O que faz |
|---|---|---|
| Escolha da unidade | `CoreAudioSharedUnit.cpp` 82-95 e 253 | `m_shouldUseVPIO = enableEchoCancellation()`. Com VPIO: `kAudioUnitSubType_VoiceProcessingIO`; sem: `RemoteIO` no iOS e `HALOutput` no Mac. Procura o componente com `AudioComponentFindNext` e cria com `AudioComponentInstanceNew` |
| Eco ligado por padrão | `BaseAudioSharedUnit.h` 122 | `m_enableEchoCancellation { true }`; a fonte de áudio herda isso em `CoreAudioCaptureSource.cpp` 226 |
| Entrada habilitada | `CoreAudioSharedUnit.cpp` 272-277 | no iOS, `kAudioOutputUnitProperty_EnableIO` na entrada (barramento 1) |
| Função de retorno do microfone | `CoreAudioSharedUnit.cpp` 351-352 | `kAudioOutputUnitProperty_SetInputCallback` com `microphoneCallback` |
| Formato | `CoreAudioSharedUnit.cpp` 358-379 | lê `kAudioUnitProperty_StreamFormat` (escopo de saída do barramento de entrada), troca só `mSampleRate` e grava de volta; cria `AudioSampleBufferList` com `preferredIOBufferSize() * 2` quadros (o segundo argumento de `AudioSampleBufferList::create` é o número máximo de amostras, e `preferredIOBufferSize()` devolve `AudioSession::bufferSize()`, em quadros, 237-240) |
| Puxar o som | `CoreAudioSharedUnit.cpp` 164-167 e 465-475 | `processMicrophoneSamples` chama `AudioUnitRender(m_ioUnit, ..., inNumberFrames, &bufferList)`, que enche o buffer do WebKit |
| Entregar | `CoreAudioSharedUnit.cpp` 499-502 | aplica ganho se `volume() != 1` e chama `audioSamplesAvailable` |
| Passar ao processo de página | `UserMediaCaptureManagerProxy.cpp` 141-172 | guarda no `ProducerSharedCARingBuffer` (2 s de áudio) e sinaliza um semáforo a cada bloco; o processo de página lê pelo `RemoteCaptureSampleManager` |
| Onde roda | `WebPreferencesDefaultValues.cpp` 136-148 e `PlatformEnableCocoa.h` 314-320 | `defaultCaptureAudioInGPUProcessEnabled()` dá `true` quando `ENABLE(GPU_PROCESS_BY_DEFAULT)`, que no iOS vale a partir do iOS 15; o único `false` do arquivo é do Mac fora do Safari. `CaptureAudioInUIProcessEnabled` só vale `true` no Mac |
| Processo de GPU | `GPUConnectionToWebProcess.cpp` 506-509; `Configurations/GPUService.xcconfig` 26 | cria o `UserMediaCaptureManagerProxy` dentro do serviço `com.apple.WebKit.GPU` |

O processo de GPU é um só por aplicativo (`GPUProcessProxy::getOrCreate`, `GPUProcessProxy.cpp` 95-105), e daí:

- Todo aplicativo que usa `WKWebView` com microfone (navegadores de terceiros, navegador embutido de outros apps) usa a **mesma classe e a mesma função** no próprio `com.apple.WebKit.GPU`. Um gancho ali não é só do Safari.
- A ponte já conhece o nome: `com.apple.WebKit.GPU` está em `APPS_DA_INJECAO` (`app/electron/services/ios-camera-injecao.js`) como o cliente do grafo de vídeo do Safari (ADR 0053). É a mesma ideia: no iOS 16 o WebKit pede a câmera e o microfone pelo processo de GPU. O vídeo prova que o processo existe e pede a câmera; **não prova** que o áudio está lá.

## Em qual processo o som passa

| Candidato | Papel | Situação |
|---|---|---|
| `com.apple.WebKit.GPU` | cria a unidade e chama `AudioUnitRender`; guarda no anel compartilhado | **hipótese forte** (código da tag + o vídeo do Safari já chega por ele); falta log do aparelho |
| `com.apple.WebKit.WebContent` | lê o anel e entrega à `MediaStreamTrack` | só consumidor; os bytes aqui já são os do microfone real |
| `mediaserverd` | onde a ponte troca a imagem da Câmera, Instagram e WhatsApp; na `main`, troca o som só da Câmera (o do Instagram e do WhatsApp, na fila remota, vem da PR #489, ainda aberta) | **não captura o som do Safari**: o grafo do Safari não tem nó de áudio (medição de #401) |
| daemon de áudio do sistema (no iOS 16, `audiomxd` e/ou `mediaserverd` para a E/S da `RemoteIO`) | recebe o pedido de E/S da unidade | **desconhecido**: não há fonte pública; só o aparelho diz quem serve a E/S |

O som real do microfone chega ao processo de GPU de qualquer jeito: o aparelho entrega esses bytes à unidade. A pergunta útil para a ponte é onde **trocar** antes de alguém os usar.

## Formato do PCM nesse ponto

| Item | Valor | Base |
|---|---|---|
| Taxa | a da sessão de áudio (`AudioSession::sharedSession().sampleRate()`); 44,1 ou 48 kHz na medição de #401 | código (`BaseAudioSharedUnit.cpp` 41 e `CoreAudioSharedUnit.cpp` 225, 361-366) + medição anterior |
| Canais, bits, intercalado ou não | **o que a unidade der**: o WebKit só troca `mSampleRate` | código (360-366); **hipótese:** mono, ponto flutuante de 32 bits, não intercalado (o formato "nativo" das unidades de áudio no iOS), sem medir |
| Tamanho do bloco | `inNumberFrames` de cada chamada, definido pela duração do buffer de E/S da sessão; o buffer do WebKit tem `bufferSize * 2` quadros e **cresce** se a unidade devolve `kAudio_ParamError` (`m_minimumMicrophoneSampleFrames`, 372-376 e 475-477) | código; o valor real só se mede (**hipótese:** 512 a 1024 quadros, 10 a 23 ms) |
| O que a página vê | `track.getSettings()` dá `sampleRate`, `echoCancellation`, `volume`, `deviceId`; **não dá** número de canais (`settings()` em `CoreAudioCaptureSource.cpp` 287-302 só preenche esses) | código |

Comparação com o que a ponte já troca:

| | Fila remota (`BWRemoteQueueSinkNode`) | Unidade do Safari |
|---|---|---|
| Quem entrega | `CMSampleBuffer` de PCM, 48 kHz, 16 bits, mono | `AudioBufferList` na função de retorno, formato da unidade |
| Bloco | quadro por pacote do grafo | `inNumberFrames` da chamada, pode mudar entre chamadas |
| Processo | `mediaserverd` | `com.apple.WebKit.GPU` (hipótese) |
| Thread | do grafo | **thread de E/S de áudio em tempo real** |

O PCM injetado (`/pcm` de `cam-live-iphone-midia.js`, 48 kHz, 16 bits, mono) precisaria de conversão para o formato da unidade: converter inteiro de 16 bits em ponto flutuante (dividir por 32768) se a unidade for de 32 bits, e reamostrar se a sessão estiver em 44,1 kHz (ou pedir ao Mac a taxa certa).

## Dá para trocar os bytes no lugar?

Pelo código, sim: o buffer é do WebKit, é preenchido por `AudioUnitRender` e só depois lido (ganho, anel compartilhado). Quem sobrescrever os bytes logo depois da chamada e antes do `audioSamplesAvailable` entrega ao processo de página e ao site só o som injetado. Pontos de gancho, do melhor ao pior:

| Ponto | Como | Vantagens | Problemas |
|---|---|---|---|
| **A. `AudioUnitRender`, depois da chamada** | gancho da função exportada pelo AudioToolbox (hipótese: é o símbolo chamado de `CoreAudioSharedInternalUnit::render`); só mexe se a unidade é a do WebKit (`inBusNumber == 1`, e a unidade identificada na criação) | exportado e estável entre versões; vê o formato e o tamanho reais; o microfone real nunca sai da função; serve também a outros apps que usem a mesma chamada | gancho em função de áudio em tempo real: nada de alocação, bloqueio, Objective-C nem rede; o WebKit chama por ligação direta, então só um gancho no corpo da função pega |
| B. Trocar a função de retorno | gancho de `AudioUnitSetProperty` com `kAudioOutputUnitProperty_SetInputCallback`, e embrulhar `microphoneCallback` | pega só a unidade de captura | o embrulho ainda cai em `AudioUnitRender`; sem ganho sobre A |
| C. `CoreAudioSharedUnit::processMicrophoneSamples` | gancho por símbolo ou padrão de bytes dentro do WebCore | acerta o ponto exato | símbolo C++ sem exportação, dentro do cache de bibliotecas do sistema, muda a cada versão; frágil |
| D. No processo de página | trocar o conteúdo do anel compartilhado | | o microfone real já chegou ao anel; a corrida com o leitor deixa vazar |
| E. No daemon de áudio | trocar na E/S do sistema | serviria todo app, inclusive TikTok e chamadas | processo desconhecido, mais sensível; não há fonte para planejar |

**Recomendação de desenho: ponto A**, sob duas condições que o aparelho precisa confirmar: (1) o formato real e o tamanho do bloco (roteiro V3); (2) o processo de GPU deixa o gancho ler o PCM do Mac sem bloquear (V5).

### O que a ponte precisaria

1. **Carregar em `com.apple.WebKit.GPU`.** O filtro de `iphone/camera/OBSGraphBridge.plist` hoje lista só `mediaserverd`. O processo de GPU seria um segundo alvo, com o mesmo pacote ou outro, e um estado próprio (a ponte atual guarda o estado dentro do `mediaserverd`).
2. **Dados sem bloquear a thread de áudio.** A busca por rede ou socket de `Audio.m` (`fetchAudio`) é de outra thread e não pode ser chamada na de E/S. O desenho seria uma fila circular preenchida por uma thread própria e lida pelo gancho só com cópia de memória, com silêncio quando falta dado (e contador, como `audioDropped`).
3. **Conversão de formato** (acima) e **troca por bloco**: o gancho copia exatamente `inNumberFrames` amostras por canal, e preenche com o mesmo valor todos os canais se a unidade tiver mais de um.
4. **Acesso ao PCM.** A caixa de areia do processo de GPU é mais fechada que a do `mediaserverd`: **hipótese** de que ela não deixa abrir o mesmo soquete Unix usado hoje. Se não deixar, é preciso outro canal (soquete numa pasta permitida, ou memória compartilhada preenchida pelo `mediaserverd`, que já tem o PCM). V5 responde.
5. **Ligar e desligar com a injeção**, com a mesma regra de hoje: sem injeção ligada o gancho passa direto e devolve o microfone real.

### Riscos

- **Queda do processo de GPU.** O WebKit sobe outro processo e a faixa de áudio do site falha; não se sabe como o Safari reage. O histórico do `mediaserverd` (reinícios do Safari, `quedas-da-camera.md`) pede que o gancho novo comece só de leitura.
- **Microfone real vazando.** Só o ponto A garante que o real não passa. Se a página pedir `echoCancellation: false` e o WebKit recriar a unidade (de `VoiceProcessingIO` para `RemoteIO`) enquanto o gancho está ligado, a unidade nova também tem de ser identificada; sem isso o real vaza até a próxima chamada. V4 mede a reconfiguração.
- **Efeito além do Safari.** O mesmo gancho pega todo `WKWebView` com microfone: é o que a spec quer ("100% injetado onde o Nova alcança"), mas amplia o que provar.

## Roteiro de verificação no aparelho

Para quem tem o aparelho e a trava do Mac de prova, usando o preparo de `roteiro-preparo-e-restauracao.md` (funções `no_iphone` e `como_root`, `$PASTA`) e a página de `scripts/prova/camera/pagina-de-prova.html`. **Nenhum passo está feito.** Cada um diz o que confirma a hipótese e o que a derruba.

**Aviso sobre a página de prova.** O modo `som` da página pede `echoCancellation: false` (`pagina-de-prova.html`, função `som`), então ele exercita a unidade `RemoteIO`, e não a `VoiceProcessingIO` que um site comum recebe. A medição de #401 listou o microfone do Safari com "cancelamento de eco ligado". Os dois caminhos usam a mesma `AudioUnitRender`, mas os dois precisam ser medidos; a variante com o padrão pede uma página nova (fora desta pesquisa).

| Passo | Pergunta | Como | Hipótese confirmada se | Derrubada se |
|---|---|---|---|---|
| **V1** | Quais processos existem durante o `getUserMedia` de áudio? | `no_iphone ps -ax -o pid=,comm=` antes e durante `?modo=som&segundos=20`, filtrando por `WebKit`, `MobileSafari`, `mediaserverd`, `audiomxd` | há um `com.apple.WebKit.GPU` durante a captura | não há processo de GPU; a captura está no `WebContent` ou na interface |
| **V2** | Qual processo cria a unidade de áudio? | no Mac, `idevicesyslog` durante a página, filtrando a linha `Successfully created a CoreAudioSharedInternalUnit` (é `RELEASE_LOG`, sem dado privado, em `CoreAudioSharedUnit.cpp` 118) e as de `CoreAudioSharedUnit::` | a linha traz o nome e o número do processo de GPU, no mesmo instante em que o `getUserMedia` resolve | a linha vem de outro processo, ou não vem (o canal de log do WebRTC pode estar desligado: registrar isso) |
| **V3** | Formato e bloco no ponto de captura | versão só de leitura do pacote (`medicao4`, a criar): filtro com `com.apple.WebKit.GPU`; na primeira chamada de `AudioUnitRender` do barramento 1 registra processo, taxa, canais, bits, flags do formato, `inNumberFrames` e `mDataByteSize`, e depois só conta chamadas | contador sobe durante a captura e para ao fechar a página; formato registrado | contador em 0 com a página captando (ponto errado) |
| **V4** | Eco ligado versus desligado | repetir V2 e V3 com o `getUserMedia` padrão e com `echoCancellation: false`; ler `track.getSettings()` na página | VPIO no padrão, `RemoteIO` sem eco; a unidade é recriada ao trocar na mesma sessão | os dois usam a mesma unidade, ou o formato difere entre eles (então o gancho precisa ler o formato por chamada) |
| **V5** | O processo de GPU alcança o PCM do Mac? | na versão de leitura, tentar abrir o soquete de `/pcm` e registrar o erro (sem trocar nada) | abre e lê, ou um canal alternativo que a ponte já usa funciona | `Operation not permitted` ou equivalente: a ponte precisa de memória compartilhada pelo `mediaserverd` |
| **V6** | Trocar no lugar mantém a captura de pé? | só depois de V1 a V5: gancho que sobrescreve o buffer por um tom de 1 kHz; modo `som` mede o tom e o nível de 5 s | tom na página com nível perto de 0,35 e microfone real ausente, `pid` do processo de GPU igual do início ao fim, sem relatório de falha novo | o tom some ou a captura cai |

V1 e V2 não precisam de pacote novo e já dizem se o processo é o de GPU. Registre cada passo com a data, o `pid` e a saída crua, como as outras pesquisas desta pasta.

## O que não foi feito

- Nada foi medido no aparelho; todo o mapa acima sai do código da tag do iOS 16.7.2.
- A tag é do iOS 16.7.2 e não o binário do 16.7.16: o nome do processo, os símbolos e a escolha entre as unidades podem diferir.
- Não foi pesquisado o que o TikTok e o WhatsApp usam para captar som; o TikTok não passou pelo grafo na medição de #423 e **pode usar o mesmo caminho do `RemoteIO`** em processo próprio, fora do processo de GPU. Fica para a medição.
- Nenhum código de gancho foi escrito, como o pedido manda.

## Rascunhos dos tickets (não abertos)

**1. Medição (abrir primeiro).** "Câmera F7: medir no aparelho onde o Safari capta o som (V1 a V5 de `som-do-safari-unidade-de-audio.md`)". Entrega: o arquivo da rodada com processo, formato, bloco, eco ligado e desligado, e a resposta de V5; uma versão só de leitura do pacote com o filtro de `com.apple.WebKit.GPU`. Atenção ALTA (carrega a ponte em outro processo), prova no aparelho. Fecha com a decisão de fazer ou não o ticket 2.

**2. Implementação (só se V1 a V5 confirmarem).** "Câmera F7: som injetado na unidade de áudio do Safari". Entrega: gancho do ponto A em `com.apple.WebKit.GPU`, fila circular fora da thread de áudio, conversão de formato, contadores (`audioReplaced`, `audioDropped`) e o estado de ligado e desligado. Critérios: V6 (tom de 1 kHz no Safari, microfone real ausente, mesmo `pid`) e teste de unidade da conversão de formato e da fila. Bloqueado pelo ticket 1.

**Decisão de não fazer**, se V1 mostrar que o som do Safari não passa por um processo que a ponte pode carregar, ou V5 mostrar que o processo de GPU não alcança nenhum canal: o Safari fica com o microfone real e a spec registra o limite (hoje já registrado em `som-por-app-com-injecao.md`).

## Fontes

- WebKit, tag `releases/Apple/Safari-16.6-iOS-16.7.2` (commit `fa74de80`, 04/10/2023), repositório `github.com/WebKit/WebKit`:
  - `Source/WebCore/platform/mediastream/mac/CoreAudioSharedUnit.cpp`, `.h`, `BaseAudioSharedUnit.cpp`, `.h`, `CoreAudioCaptureSource.cpp`
  - `Source/WebKit/UIProcess/Cocoa/UserMediaCaptureManagerProxy.cpp`
  - `Source/WebKit/GPUProcess/GPUConnectionToWebProcess.cpp`
  - `Source/WebKit/Shared/WebPreferencesDefaultValues.cpp`, `Source/WTF/wtf/PlatformEnableCocoa.h`
  - `Source/WebKit/UIProcess/GPU/GPUProcessProxy.cpp`, `Source/WebKit/Configurations/GPUService.xcconfig`
- Neste repositório: `iphone/camera/Saidas.m` (`bridgeQueueSinkRender`), `iphone/camera/Audio.m`, `iphone/camera/OBSGraphBridge.plist`, `app/electron/services/ios-camera-injecao.js`, `docs/adr/0053-as-amostras-do-obs-imitam-o-que-o-no-nativo-entregaria.md`, `scripts/prova/camera/pagina-de-prova.html`.
- Pesquisas desta pasta: `som-por-app-com-injecao.md` (Safari, Instagram, WhatsApp e TikTok medidos), `quedas-da-camera.md` (reinícios do `mediaserverd` no Safari), `roteiro-medidas.md` (F7b).
- O caminho do PCM novo (`fetchPcm`, `substituirPcmDaFila`, `/pcm`) vem da PR #489, aberta quando esta pesquisa foi escrita e ainda fora da `main`; não foi lido aqui.

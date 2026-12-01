# Bateria e estado térmico com a câmera ligada: quem lê e o que muda com a injeção

Pesquisa do ticket "Pesquisa F10: bateria e estado térmico coerentes com a câmera ligada, se os apps leem" (#453), filha da spec "Câmera do iPhone estável e realista" (#427). Pergunta: Câmera, Safari, Instagram, TikTok e WhatsApp leem o nível e o estado da bateria e o estado térmico do sistema durante a captura, e a curva de 10 minutos com a câmera real é diferente da curva com a injeção ligada no mesmo app.

Medido em 01/12/2026 no iPhone 8 Plus de prova (iOS 16.7.16), com um pacote de teste descartável só de leitura (ganchos que chamam o método original primeiro e só depois anotam a chamada e o valor devolvido; nada é alterado) e uma ferramenta de amostragem que lê bateria e estado térmico a cada 5 s. O pacote de câmera instalado (`0.1-41`) não foi trocado: a injeção foi ligada e desligada pelo serviço de teste de sempre. No fim os dois pacotes de teste foram removidos e a lista de pacotes do iPhone ficou igual à do começo.

## Resposta curta

- **Três apps leem, dois não.** Instagram, TikTok e WhatsApp leem `UIDevice.batteryLevel`, `UIDevice.batteryState` e `NSProcessInfo.thermalState` e pedem aviso de mudança dos três. A Câmera da Apple e o Safari não fizeram nenhuma dessas chamadas (a Câmera e o Safari carregaram o gancho, então a ausência é medida, não falha de gancho).
- **Só o TikTok lê durante a captura.** Com a câmera dele aberta, leu o estado térmico cerca de uma vez por segundo, todo o tempo (565 leituras em 10 min), e a bateria quase tão seguido (157 do nível, 206 do estado). Instagram e WhatsApp leram na abertura do app e não leram de novo nos 20 s seguintes com a câmera aberta.
- **Com a câmera real o aparelho esquenta; com a injeção, não.** No TikTok, câmera real: estado térmico 0 → 1 aos 35 s → 2 ("sério") aos 255 s, e ficou em 2 até o fim dos 10 min. Com a injeção ligada, partindo do mesmo estado 0: ficou em 0 nos 10 min inteiros. **O TikTok viu exatamente essa diferença** (leu 1 e 2 na câmera real e só 0 com a injeção).
- **Bateria: sem diferença medida, e a medição não decide nada.** O iPhone de prova fica no cabo: o nível ficou em 100% nas duas curvas. Na câmera real a fonte oscilou sozinha entre cabo e bateria (25 de 121 amostras em bateria) e o app viu os estados `3` e `1`; com a injeção a fonte ficou sempre no cabo e o app viu só `3`. A corrente instantânea que o aparelho expõe ficou fixa em 997 mA nas duas, então não serve de sinal. A curva de gasto só dá para medir com o aparelho fora do cabo, e a ponte USB da injeção usa o cabo.
- **Decisão: há ticket de implementação, só para o estado térmico** (texto proposto no fim). A bateria fica fora até alguém medir fora do cabo.

## Quem lê (item a)

Método observado em cada app, com a câmera aberta. Valores lidos: `batteryLevel` 1 (100%), `batteryState` 3 (cheia) ou 1 (sem cabo), `thermalState` 0 a 2.

| App | Lê bateria? | Lê estado térmico? | O que foi feito na medição | Chamadas observadas |
|---|---|---|---|---|
| Câmera (Apple) | não | não | abrir, tirar foto, trocar para a frontal | nenhuma |
| Safari | não | não | página com `getUserMedia`, câmera liberada na janela do sistema | nenhuma no app; a página não tem `navigator.getBattery` nem estado térmico (o Safari não oferece essas interfaces) |
| Instagram | sim | sim | abrir o app, abrir a câmera, 20 s depois, sem publicar | na abertura: `thermalState` (25 vezes), `batteryLevel` e `batteryState` (16 cada), `setBatteryMonitoringEnabled:` (1), avisos `UIDeviceBatteryLevelDidChangeNotification`, `UIDeviceBatteryStateDidChangeNotification` e `NSProcessInfoThermalStateDidChangeNotification`; nenhuma nova nos 20 s com a câmera aberta |
| TikTok | sim | sim | abrir o app, abrir a câmera do "+", 20 s e depois as curvas de 10 min, sem gravar | as mesmas chamadas e os mesmos três avisos, repetidos o tempo todo: 74 do estado térmico, 44 do nível e 28 do estado só na primeira abertura, e mais 27 chamadas em 20 s com a câmera aberta |
| WhatsApp | sim | sim | abrir o app, abrir a câmera, 20 s depois | na abertura: 1 do estado térmico, 2 do nível, 5 do estado, 1 `setBatteryMonitoringEnabled:` e os três avisos; nenhuma nos 20 s com a câmera aberta |

Limites da observação:

- Só o processo principal de cada app tem o gancho. No Safari a leitura da página aconteceria no processo de web, que não foi observado; o que vale para o Safari é que a página não encontra interface nenhuma (`getBattery` e estado térmico não existem no `navigator`).
- A Câmera foi medida só abrindo, com uma foto e uma troca de lente, sem vídeo. Se ela lesse só durante gravação longa, esta medição não pegaria.
- Instagram e WhatsApp foram vistos por 20 s com a câmera aberta. Se eles passam a ler depois de minutos, não foi visto.

## As curvas (item b)

App: câmera do TikTok, que é o que lê durante a captura. Mesma tela, aparelho no cabo, 10 min cada, uma amostra a cada 5 s (121 amostras). Antes de cada curva o aparelho ficou na tela inicial até o estado térmico voltar a 0 (cerca de 3 min e meio, antes da curva com a injeção; a da câmera real partiu de 0 com o aparelho já em repouso).

| Tempo | Câmera real: estado térmico | Injeção ligada: estado térmico |
|---|---|---|
| 0 s | 0 | 0 |
| 35 s | 1 | 0 |
| 60 s a 250 s | 1 | 0 |
| 255 s | 2 | 0 |
| 300 s a 600 s | 2 | 0 |

Tempo em cada estado (121 amostras): câmera real, 7 em 0, 44 em 1 e 70 em 2; injeção, 121 em 0.

O que o TikTok leu nas duas janelas: na câmera real, o estado térmico 0 (38 leituras, quase todas na abertura), 1 (206) e 2 (321); com a injeção, só 0 (160 leituras).

Bateria nas duas curvas: nível 100% o tempo todo; temperatura da bateria entre 28,9 e 29,3 °C nas duas (a bateria não esquenta com a câmera; o que sobe é o estado do sistema); corrente instantânea fixa em 997 mA nas duas; fonte oscilando entre cabo e bateria só na câmera real.

## O que isso quer dizer

- A diferença de estado térmico existe e o app a enxerga. A injeção deixa o aparelho frio justamente por não usar o sensor, e o TikTok lê isso uma vez por segundo. Quem cruzasse "câmera aberta por 5 min" com "estado térmico 0" veria uma câmera que não esquenta. Esta pesquisa não mede se o app usa isso para alguma decisão; mede só que ele lê e que o valor diverge.
- O que a injeção ainda tem de igual à câmera real: nada em bateria foi medido como diferente, mas porque o aparelho no cabo esconde a curva, não porque ela seja igual.
- O estado térmico é um número de 0 a 3 que o sistema devolve; seguir a curva da câmera real quer dizer devolver 1 aos poucos segundos e 2 depois de alguns minutos de câmera aberta, e voltar a 0 depois que a câmera fecha. Não é um valor que o Nova hoje tenha como alterar: não existe nenhum código de bateria ou de estado térmico no repositório.

## Limites desta medição

- **Uma curva de cada.** Cada condição foi medida uma vez. O tempo exato (35 s e 255 s) pode mudar de uma rodada para outra e com o calor do ambiente; que a câmera real chega ao estado 2 em poucos minutos e que a injeção fica em 0 não deve mudar.
- **A imagem do TikTok com a injeção ficou preta.** O serviço de teste mandou quadros o tempo todo (o contador de quadros emitidos subiu de forma contínua e o TikTok aparece entre os apps vistos pela ponte), mas a prévia dele ficou preta nas duas capturas de tela, e a da câmera real também ficou escura (o aparelho estava com a lente virada para a mesa). Não foi confirmado, só pela tela, que o TikTok mostrava a imagem enviada. O estado térmico em 0 é coerente com a câmera real não estar em uso, que é o que a pergunta quer saber, mas uma repetição com a imagem confirmada na tela fecha essa dúvida.
- **Bateria só no cabo** (ver acima). A corrente instantânea de 997 mA fixa em todas as amostras deve ser tratada como leitura sem valor.
- **Só o TikTok em 10 min.** Câmera, Instagram e WhatsApp não foram medidos por 10 min; para eles só se sabe se leem na abertura e nos 20 s seguintes.
- Nada foi publicado, gravado nem enviado em nenhum app, e nenhum app pediu login.

## Ticket de implementação proposto

**Há ticket, só para o estado térmico, filho da #427.** Critério da própria #453 ("algum app lê e a diferença é visível"): o TikTok lê e a diferença é 2 contra 0. Proposta de escopo:

1. Medir de novo, com a imagem confirmada na tela do app, antes de mexer em qualquer valor.
2. Decidir se o Nova devolve ao app um estado térmico que sobe com o tempo de câmera aberta (1 em poucos segundos, 2 depois de alguns minutos) e volta a 0 quando a câmera fecha, só enquanto a injeção está ligada e só nos apps que leem.
3. Medir a bateria fora do cabo antes de decidir se o nível também entra.

Se o dono preferir não mexer em valor lido pelo app (risco de criar uma inconsistência pior que a atual), a frente fecha sem código: o que se perde é só a diferença de estado térmico em sessões de câmera de mais de 5 minutos.

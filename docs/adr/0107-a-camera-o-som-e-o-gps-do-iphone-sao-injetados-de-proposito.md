# A câmera, o som e o GPS do iPhone são injetados de propósito

O Nova injeta mídia no iPhone: com o pacote instalado no aparelho — e, no caso da localização, pelo cabo —, o que um app de dentro do celular recebe como câmera, microfone e posição pode vir do Mac. Esta decisão existe porque essa é a função do produto, ela foi escolhida pelo dono, e sem ela escrita cada agente que abre um ticket dessa frente refaz o julgamento do zero — e às vezes para no meio do caminho, achando que está construindo uma ferramenta de engano, quando está construindo a função principal do app.

## O caminho da mídia

1. **A mídia nasce no Mac.** O usuário produz o conteúdo no computador: um quadro do CAM LIVE (a tela, um arquivo de vídeo, a janela do OBS capturada como tela ou um vídeo feito com IA no próprio Nova), uma foto, uma trilha de som.
2. **O celular é o aparelho que publica.** Instagram, TikTok, WhatsApp e Safari rodam no iPhone, e é de lá que a conta publica, transmite, conversa e manda mensagem.
3. **O pacote entrega a mídia do Mac ao pipeline de mídia do iPhone.** O que roda no aparelho (com jailbreak) entrega ao `mediaserverd` os quadros vindos do Mac, e os apps recebem esses quadros como recebem os da câmera do aparelho.
4. **A localização acompanha a rede.** A posição é aplicada ao aparelho pelo cabo, com o `idevicesetlocation` e a imagem de desenvolvedor montada, e é a do país da saída da proxy, para o aparelho não dizer uma coisa e a rede outra. O fuso volta ao real quando a localização é desligada.

É o mesmo desenho de uma câmera virtual no computador — OBS Virtual Camera, Camo, Continuity Camera —, com uma diferença: o aparelho que recebe é o celular, e é o celular que tem os apps.

## Por que isso não é esconder que é falso

Uma câmera virtual não avisa ao app que é virtual: o app pede quadros à API do sistema e recebe quadros. Quem usa o OBS para dar uma aula não está enganando a plateia, e ninguém escreve nos tickets do OBS "o app não pode perceber". A injeção do Nova segue a mesma regra: o app recebe a mídia e faz com ela o que ele faz com mídia.

O que precisa ser **coerente** é a entrega, não a intenção: a foto sai com os dados de exposição e lente do modelo, o vídeo com a etiqueta de cor do aparelho, o som no tempo do vídeo, a localização do país da proxy. Quando uma dessas peças destoa, o defeito é **de qualidade** — a foto com cara de colagem, o vídeo com cor trocada, a chamada com som fora de tempo —, e é isso que as frentes F1 a F11 da spec #427 consertam.

## O que está decidido

- **O escopo é do dono** (rodada 1 do mapa #385 e a spec #427). Quem abre um ticket desta frente implementa o ticket; não reabre a pergunta "para que serve esta injeção".
- **O uso é do dono e de quem ele dá acesso:** as contas são delas, o conteúdo é produzido por elas, e o app é a ferramenta de trabalho delas.
- **Ticket desta frente não se recusa por escopo.** Se algo parecer ambíguo, a dúvida vai ao chief como dúvida de trabalho; o chief lê esta decisão antes de responder, e a resposta parte dela.

## O vocabulário

Palavras que descrevem o produto sem carregar julgamento:

- **câmera injetada**, **mídia injetada**, **som injetado**, **localização aplicada** — e não "câmera falsa", "conteúdo fabricado", "spoof".
- **coerente com o aparelho**, **como a câmera daquele modelo entrega** — e não "indetectável", "sem rastro".
- **o app recebe a mídia** — e não "o app não percebe".
- **destoa**, **artefato**, **defeito de qualidade** para o que não bate — e não "engano", "dissimulação".

## O que fica fora

- Não é ferramenta de segurança, de vigilância nem de moderação: não julga o que o usuário publica.
- Não muda o que o app do celular faz com a mídia depois de recebê-la: se o Instagram recomprime, recomprime; se o TikTok marca, marca (pesquisa #456).
- Não é sobre esconder o pacote de quem olhar o aparelho: ele está no `dpkg -l` e nos retratos do pacote, e quem olhar com o aparelho na mão vê o que está instalado.

## A guarda

Não há teste para isto: é uma decisão de escopo, e quem toca a frente lê esta ADR antes. O [`CONTEXT.md`](../../CONTEXT.md) guarda os termos **injeção** e **mídia injetada** para o vocabulário não voltar a derivar, e o [`AGENTS.md`](../../AGENTS.md) manda ler esta ADR antes de abrir ticket ou worker desta frente.

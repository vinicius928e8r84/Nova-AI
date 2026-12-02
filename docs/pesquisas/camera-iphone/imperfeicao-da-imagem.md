# Imperfeição controlada da imagem: tremor, grão e exposição

Parte do ticket #452 (spec #427). Descreve a tabela de limites que o efeito usa e como medir uma câmera de verdade para trocar os números.

## A tabela é provisória

Os números de `LIMITES` em `app/dist/cam-live-imperfeicao.js` **não foram medidos num iPhone**. Foram escolhidos de propósito abaixo do que uma câmera de celular costuma mostrar, para que o efeito fique sempre aquém do real até a medida chegar. Cada linha deve ser trocada pela medida feita com o script abaixo.

| Câmera | Luz | Ruído por canal (R/G/B, em níveis de 0 a 255) | Exposição (variação do ganho) |
|---|---|---|---|
| traseira | boa | 1,2 / 1,0 / 1,4 | 1 % |
| traseira | pouca | 4,5 / 3,5 / 5,5 | 2 % |
| frontal | boa | 1,6 / 1,3 / 1,8 | 1 % |
| frontal | pouca | 6,0 / 4,5 / 7,0 | 2 % |

| Apoio | Tremor (px, no lado menor de 1080) |
|---|---|
| na mão (`mao`) | 1,5 |
| no suporte (`suporte`) | 0,3 |

- "Luz boa" é luminância média da cena de 0,4 para cima; "pouca luz", de 0,15 para baixo. Entre as duas, o efeito interpola.
- O tremor escala com o lado menor do quadro (meio pixel a 360 vira 1,5 a 1080).
- Câmera ou apoio fora da tabela desligam o efeito: o quadro sai igual à fonte. Até a ponte dizer qual câmera o app abriu, a câmera é desconhecida.

## Como o efeito usa os números

- Tremor e exposição seguem um passeio com inércia (AR(1)): cada quadro puxa o anterior e soma um passo aleatório, com desvio de metade do limite e corte no limite. A semente é sorteada a cada início da transmissão, então uma sessão é reproduzível pela semente.
- O grão é uma textura de 512 px de ruído granulado 2x2 (a média de quatro vizinhos, normalizada), com o desvio de cada canal na proporção da linha "pouca luz" da câmera. A parte clara é somada e a escura subtraída do quadro, com a força da luz da cena, então o desvio vale o da tabela em qualquer brilho. O granulado em 2x2 é o que sobrevive ao JPEG de 0,85 do caminho USB: ruído de um pixel cai à metade na compressão.
- A exposição é o filtro `brightness()`, que arredonda para baixo em 8 bits: a variação no quadro pode passar do limite em até um nível (0,8 % num fundo de 128).

## Como medir uma câmera

```bash
node scripts/medicao/imperfeicao-do-video.js gravacao.mov --apoio suporte --quadros 300
```

O script lê o vídeo pelo `ffmpeg` (ou `NOVA_FFMPEG`, `--ffmpeg`) e devolve:

- **tremor**: o deslocamento entre quadros seguidos, achado com precisão de fração de pixel no recorte central, somado numa trajetória; o tremor é o quanto a trajetória sai da média móvel de 15 quadros (a deriva lenta não conta), na escala de 1080;
- **ruído por canal**: a diferença entre quadros seguidos nos blocos planos de 8x8 (vizinhos com até 2 níveis de diferença), dividida por raiz de 2, mediana dos blocos e dos pares;
- **exposição**: o brilho médio de cada quadro contra a média móvel de 31 quadros;
- **luz**: `boa`, `pouca` ou `entre`, pelos mesmos limiares do efeito.

`pontoDaTabela` já sai no formato de uma linha da tabela. O ruído medido num `.mov` já passou pela compressão do próprio iPhone; o efeito soma o grão antes do JPEG do caminho USB, que perde parte dele.

## O que falta medir

- Traseira, no suporte, com a luz da sala: o lote do Mac grava 10 s no 8 Plus e mede (`scripts/prova/roteiros/452/aparelho.js`).
- Na mão e com pouca luz: precisa de alguém segurando o aparelho e de apagar a luz; ficam com o dono.
- Frontal: o mesmo script, com a câmera virada.

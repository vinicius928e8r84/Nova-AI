# O Groq é o último recurso do agente filho, e a web vai pelo `net` do Electron

O código do agente filho (`child-worker-*.js`) é a fonte de como as chamadas são feitas: quais arquivos, quais modelos, em que ordem, com que códigos de erro. Este registro guarda só o que o código não diz.

## O que ficou decidido

- **O Groq vem por último porque a cota dele é totalmente separada da do Gemini.** Quando a cota do Gemini acaba, a do Groq continua inteira. Por isso ele é o recurso final, e não um provedor entre os outros.
- **A pesquisa na web e a leitura de site usam o `net` do Electron, e não o `https` do Node.** O `net` usa a pilha de rede do Chromium, a mesma do renderer. Foi a correção que fez o agente funcionar com chaves e redes que o `https` do Node recusava, por problemas de SSL e de proxy. As chamadas ao Gemini e ao Groq não passaram por essa correção.
- **O enxame usa só os modelos gratuitos confirmados.**

## O que custa

- A lista de modelos do Groq muda sem aviso (já saíram modelos do ar) e precisa de revisão periódica.
- O limite do plano gratuito do Gemini é de 10 requisições por minuto. O intervalo de 6 s entre passos do ciclo ReAct (`STEP_DELAY_MS`) vem dessa conta: 60 s divididos por 10.
- Os IDs estáveis da API `v1` do Gemini funcionam com todo tipo de chave, inclusive as restritas a um projeto GCP; os aliases da `v1beta` não têm essa garantia. O agente usa só a `v1beta`. Esta é uma observação herdada do registro anterior, que dizia o contrário do código e não foi provada de novo: se uma chave restrita a projeto falhar em todos os modelos, a `v1` é o primeiro suspeito.

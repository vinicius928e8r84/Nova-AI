$1 == "imagem" { imagens++; quando_imagem[imagens] = $2 }
$1 == "som" { sons++; quando_som[sons] = $2 }
END {
  for (n = 1; n <= imagens; n++) {
    melhor = 0
    for (m = 1; m <= sons; m++) {
      distancia = quando_som[m] - quando_imagem[n]
      if (distancia < 0) distancia = -distancia
      if (distancia < 1 && (melhor == 0 || distancia < menor)) { melhor = m; menor = distancia }
    }
    if (melhor) printf "piscada %d: imagem %.3f s, som %.3f s, atraso %.3f s\n", n, quando_imagem[n], quando_som[melhor], quando_som[melhor] - quando_imagem[n]
    else printf "piscada %d: imagem %.3f s, sem tom a menos de 1 s\n", n, quando_imagem[n]
  }
  printf "piscadas de imagem %d, tons %d\n", imagens, sons
}

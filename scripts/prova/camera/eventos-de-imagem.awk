BEGIN { FS = "," }
anterior != "" && $2 - anterior > 40 { print "imagem", $1 }
{ anterior = $2 }

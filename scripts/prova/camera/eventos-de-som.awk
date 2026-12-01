BEGIN { FS = "," }
anterior != "" && anterior <= -30 && $2 > -30 { print "som", $1 }
{ anterior = $2 }

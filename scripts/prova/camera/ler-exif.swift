import Foundation
import ImageIO

guard CommandLine.arguments.count == 2 else {
    FileHandle.standardError.write(Data("uso: swift ler-exif.swift arquivo.heic\n".utf8))
    exit(2)
}

let endereco = URL(fileURLWithPath: CommandLine.arguments[1]) as CFURL
guard let fonte = CGImageSourceCreateWithURL(endereco, nil),
      let propriedades = CGImageSourceCopyPropertiesAtIndex(fonte, 0, nil) as? [String: Any] else {
    FileHandle.standardError.write(Data("o arquivo não abriu como imagem\n".utf8))
    exit(1)
}

func imprimir(_ valor: Any, _ caminho: String) {
    if let grupo = valor as? [String: Any] {
        for chave in grupo.keys.sorted() {
            imprimir(grupo[chave]!, caminho.isEmpty ? chave : "\(caminho).\(chave)")
        }
    } else {
        print("\(caminho)=\(valor)")
    }
}

imprimir(propriedades, "")

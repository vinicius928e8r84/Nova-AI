on run argv
	set escolha to item 1 of argv
	set nomes to {"Permitir", "OK", "Allow"}
	if escolha is "negar" then set nomes to {"Não Permitir", "Don’t Allow", "Don't Allow"}
	tell application "System Events"
		repeat 200 times
			try
				tell process "UserNotificationCenter"
					repeat with botao in (every button of window 1)
						if nomes contains (name of botao as text) then
							click botao
							return "clicou: " & (name of botao as text)
						end if
					end repeat
				end tell
			end try
			delay 0.1
		end repeat
	end tell
	return "nenhum diálogo apareceu"
end run

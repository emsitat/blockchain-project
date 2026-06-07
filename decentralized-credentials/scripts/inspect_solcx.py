import solcx
print([a for a in dir(solcx) if not a.startswith('__')])

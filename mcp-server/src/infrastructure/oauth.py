# <!--===============================================
#   SERVICE: OAUTH 2.0
# ================================================-->

class OAuth:

    async def get_access_token()	#Return a valid cached token or obtain a new one
    
    async def request_access_token()	#Request a token from Django OAuth endpoint
    
    def is_token_expired()	#Check token expiration
    
    async def invalidate_token()	#Invalidate the cached token
    
    async def refresh_access_token()	#Re-acquire a token when necessary
    
    async def close()	#Close HTTP connections
    
    async def __aenter__()	#Initialize async context
    
    async def __aexit__()	#Clean up resources
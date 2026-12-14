# 1. Create a token on GitHub1.

***
Go to GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)2. 
Click Generate new token (classic3. )
Tick write:packages (this also covers read:packages). Add delete:packages only if you want to delete images late4. r.
Generate it and copy the token immediately, because GitHub won't show it again.

***

### If your repo belongs to an organization, you may also need to click Configure SSO → Authorize next to the token, if the org uses SSO


# 2. Log in from your terminal

***bash 

export CR_PAT=your_token_here
echo $CR_PAT | docker login ghcr.io -u YOUR_GITHUB_USERNAME --password-stdin

***

## Use your GitHub username (not your email), and the token as the password (not your GitHub account password).

# 3. Check it worked

***bash 

docker push ghcr.io/yourgithubname/hrms-web:1.0.0

***






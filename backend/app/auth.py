import secrets
from functools import lru_cache

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.database import Settings


@lru_cache(maxsize=2)
def keys(issuer):
    return jwt.PyJWKClient(issuer + ".well-known/jwks.json", timeout=5)


def identity(credentials: HTTPAuthorizationCredentials = Depends(HTTPBearer())):
    config = Settings()
    token = credentials.credentials
    if (config.environment == "local" and len(config.local_demo_token) >= 32
            and secrets.compare_digest(token.encode(), config.local_demo_token.encode())):
        return "local:demo"
    issuer = config.auth_issuer
    if issuer.startswith("https://") and issuer.endswith("/") and config.auth_audience:
        try:
            key = keys(issuer).get_signing_key_from_jwt(token)
            claims = jwt.decode(token, key.key, algorithms=["RS256"], issuer=issuer,
                                audience=config.auth_audience, options={"require": ["exp", "sub", "iat"]})
            if claims["sub"] and claims.get("gty") != "client-credentials":
                return issuer + "|" + claims["sub"]
        except jwt.PyJWTError:
            pass
    raise HTTPException(401, "Invalid credentials")


def throttle(subject: str = Depends(identity)):
    import redis
    import time
    config = Settings()
    if config.environment == "local":
        return
    cache = redis.Redis.from_url(config.redis_url, socket_timeout=2, socket_connect_timeout=2)
    key = f"api:{subject}:{int(time.time()) // 60}"
    try:
        count, _ = cache.pipeline().incr(key).expire(key, 120).execute()
    except redis.RedisError:
        raise HTTPException(503, "Rate limiter unavailable")
    if count > 120:
        raise HTTPException(429, "Request limit exceeded")

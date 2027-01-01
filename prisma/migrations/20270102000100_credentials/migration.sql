CREATE TABLE "StudentCredential" (
    "userId" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    CONSTRAINT "StudentCredential_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "StudentCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

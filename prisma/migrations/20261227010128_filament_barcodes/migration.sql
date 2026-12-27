-- CreateTable
CREATE TABLE "FilamentBarcode" (
    "code" TEXT NOT NULL PRIMARY KEY,
    "filamentId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FilamentBarcode_filamentId_fkey" FOREIGN KEY ("filamentId") REFERENCES "Filament" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "FilamentBarcode_filamentId_idx" ON "FilamentBarcode"("filamentId");

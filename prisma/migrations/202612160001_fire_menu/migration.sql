ALTER TABLE "Tenant" ADD COLUMN "menuAccent" TEXT, ADD COLUMN "menuWelcome" TEXT NOT NULL DEFAULT 'Descubre el sabor. Elige tus favoritos.', ADD COLUMN "menuFeatured" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Tenant" ADD CONSTRAINT "Tenant_menuAccent_valid" CHECK ("menuAccent" IS NULL OR "menuAccent" ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE "Tenant" ADD CONSTRAINT "Tenant_menuWelcome_valid" CHECK (char_length("menuWelcome") <= 140);

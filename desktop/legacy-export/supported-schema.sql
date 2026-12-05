-- Historical reference for the merged legacy revision a55cdc127c38.
-- Reconstructed from the seven migrations listed in SCHEMA_REFERENCE.md.
-- NOT an upgrade, recovery, or schema-repair script. Never apply to a restored
-- source to make it pass validation. For an empty disposable fixture only.
-- Includes the excluded users table for historical completeness, but no users
-- or other application data. Python-side UUID/onupdate defaults are not SQL.

BEGIN;

CREATE TYPE public.catalogitemtype AS ENUM ('book', 'dvd', 'cd', 'magazine', 'other');
CREATE TYPE public.catalogitemstatus AS ENUM ('available', 'borrowed', 'reserved', 'damaged', 'lost');
CREATE TYPE public.patronstatus AS ENUM ('active', 'inactive', 'suspended');
CREATE TYPE public.loanstatus AS ENUM ('active', 'returned', 'overdue', 'lost');
CREATE TYPE public.userrole AS ENUM ('admin', 'librarian', 'user');

CREATE TABLE public.alembic_version (
    version_num varchar(32) NOT NULL PRIMARY KEY
);
INSERT INTO public.alembic_version (version_num) VALUES ('a55cdc127c38');

CREATE TABLE public.catalog_items (
    id uuid PRIMARY KEY,
    catalog_id varchar(20) NOT NULL,
    type public.catalogitemtype NOT NULL DEFAULT 'book',
    title varchar(500) NOT NULL,
    author varchar(255),
    isbn varchar(20),
    publisher varchar(255),
    year integer,
    description text,
    genre varchar(100),
    language varchar(50) NOT NULL DEFAULT 'English',
    location varchar(100),
    status public.catalogitemstatus NOT NULL DEFAULT 'available',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ix_catalog_items_catalog_id ON public.catalog_items (catalog_id);
CREATE INDEX ix_catalog_items_type ON public.catalog_items (type);
CREATE INDEX ix_catalog_items_title ON public.catalog_items (title);
CREATE INDEX ix_catalog_items_author ON public.catalog_items (author);
CREATE INDEX ix_catalog_items_isbn ON public.catalog_items (isbn);
CREATE INDEX ix_catalog_items_status ON public.catalog_items (status);

CREATE TABLE public.patrons (
    id uuid PRIMARY KEY,
    membership_id varchar(20) NOT NULL,
    first_name varchar(100) NOT NULL,
    last_name varchar(100) NOT NULL,
    email varchar(255),
    phone varchar(50),
    status public.patronstatus NOT NULL DEFAULT 'active',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    address text,
    birthdate date
);
CREATE UNIQUE INDEX ix_patrons_membership_id ON public.patrons (membership_id);
CREATE INDEX ix_patrons_status ON public.patrons (status);

CREATE TABLE public.loans (
    id uuid PRIMARY KEY,
    loan_id varchar(20) NOT NULL,
    catalog_item_id uuid NOT NULL REFERENCES public.catalog_items (id),
    patron_id uuid NOT NULL REFERENCES public.patrons (id),
    checkout_date timestamptz NOT NULL DEFAULT now(),
    due_date timestamptz NOT NULL,
    return_date timestamptz,
    status public.loanstatus NOT NULL DEFAULT 'active',
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ix_loans_loan_id ON public.loans (loan_id);
CREATE INDEX ix_loans_catalog_item_id ON public.loans (catalog_item_id);
CREATE INDEX ix_loans_patron_id ON public.loans (patron_id);
CREATE INDEX ix_loans_status ON public.loans (status);

CREATE TABLE public.app_settings (
    key varchar(100) PRIMARY KEY,
    value text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.users (
    id uuid PRIMARY KEY,
    username varchar(50) NOT NULL,
    email varchar(255),
    hashed_password varchar(255) NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    role public.userrole NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ix_users_username ON public.users (username);
CREATE UNIQUE INDEX ix_users_email ON public.users (email);
CREATE INDEX ix_users_role ON public.users (role);

COMMIT;

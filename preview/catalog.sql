-- Isolated synthetic data model with the same public views as the storefront database.
create schema whose_bag;
create table whose_bag.products (
  id uuid primary key, code text, slug text, version int default 1, created_at timestamptz default now(),
  published_at timestamptz default now(), document jsonb, deleted_at timestamptz, visible bool,
  status text, starts_at timestamptz, ends_at timestamptz
);
create table whose_bag.product_variants (
  id uuid primary key, product_id uuid, code text, stock int, position int, document jsonb,
  active bool, removed_at timestamptz
);
create table whose_bag.product_identifiers (value text, product_id uuid, kind text);
create table whose_bag.product_images (id uuid primary key, mime text, content bytea);
create table whose_bag.product_image_links (product_id uuid, image_id uuid, public_eligible bool);
create view whose_bag.published_products with (security_barrier=true) as
select p.id,p.code,p.slug,p.version,p.created_at,p.published_at,
       p.document - array['cost','lowStockThreshold','trackStock','soldOutBehavior'] as document
from whose_bag.products p
where p.deleted_at is null and p.visible and p.status in ('published','scheduled')
  and (p.starts_at is null or p.starts_at <= statement_timestamp())
  and (p.ends_at is null or p.ends_at > statement_timestamp())
  and ((p.document->>'soldOutBehavior') is distinct from 'hide' or (p.document->>'stock')::int > 0);
create view whose_bag.published_variants with (security_barrier=true) as
select v.id,v.product_id,v.code,v.stock,v.position,v.document
from whose_bag.product_variants v join whose_bag.published_products p on p.id=v.product_id
where v.active and v.removed_at is null;
create view whose_bag.published_product_urls with (security_barrier=true) as
select i.value,i.product_id from whose_bag.product_identifiers i
join whose_bag.published_products p on p.id=i.product_id where i.kind='url';
create view whose_bag.published_product_images with (security_barrier=true) as
select a.id,a.mime,a.content from whose_bag.product_images a
where exists (select 1 from whose_bag.product_image_links l join whose_bag.published_products p on p.id=l.product_id
              where l.image_id=a.id and l.public_eligible);



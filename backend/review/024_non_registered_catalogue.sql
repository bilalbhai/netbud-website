begin;

-- NetBud is not currently GST-registered. Preserve advertised gross prices,
-- record that GST is not charged, and avoid mislabelling supplies as GST-free.
alter table netbud.products drop constraint products_tax_class_check;
alter table netbud.products add constraint products_tax_class_check
 check (tax_class in ('unconfirmed','taxable','gst_free','not_registered'));

update netbud.products
set tax_class='not_registered',
    active=true;

commit;

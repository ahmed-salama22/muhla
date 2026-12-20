-- Read-only views (Reports and Compare may only query these). Copied verbatim from db/schema.sql.
create view v_contract_terms as
select
  c.org_id, c.id as contract_id, c.slug, c.title, c.type, c.department, c.owner_name,
  v.id as vendor_id, v.name as vendor_name, v.category as vendor_category, v.critical as vendor_critical,
  max(f.value_date) filter (where f.field_key = 'start_date')            as start_date,
  max(f.value_date) filter (where f.field_key = 'end_date')              as end_date,
  bool_or(f.value_bool) filter (where f.field_key = 'auto_renew')        as auto_renew,
  max(f.value_num)  filter (where f.field_key = 'renewal_term_months')   as renewal_term_months,
  max(f.value_num)  filter (where f.field_key = 'notice_days')           as notice_days,
  max(f.value_num)  filter (where f.field_key = 'annual_value')          as annual_value,
  max(f.value_num)  filter (where f.field_key = 'total_value')           as total_value,
  max(f.value_num)  filter (where f.field_key = 'price_increase_pct')    as price_increase_pct,
  max(f.value_num)  filter (where f.field_key = 'price_increase_cap_pct') as price_increase_cap_pct,
  max(f.value_num)  filter (where f.field_key = 'liability_cap_amount')  as liability_cap_amount,
  max(f.value_text) filter (where f.field_key = 'termination_summary')   as termination_summary,
  bool_or(f.value_bool) filter (where f.field_key = 'termination_for_convenience') as termination_for_convenience,
  max(f.value_text) filter (where f.field_key = 'payment_terms')         as payment_terms,
  max(f.value_text) filter (where f.field_key = 'data_protection')       as data_protection,
  bool_or(f.value_bool) filter (where f.field_key = 'personal_data')     as personal_data,
  max(f.value_text) filter (where f.field_key = 'governing_law')         as governing_law,
  max(f.value_text) filter (where f.field_key = 'contract_language')     as contract_language,
  max(f.value_date) filter (where f.field_key = 'break_option_from')     as break_option_from,
  max(f.value_date) filter (where f.field_key = 'break_option_to')       as break_option_to,
  max(f.value_num)  filter (where f.field_key = 'guarantee_amount')      as guarantee_amount,
  max(f.value_date) filter (where f.field_key = 'guarantee_expiry')      as guarantee_expiry,
  max(f.value_text) filter (where f.field_key = 'sla_summary')           as sla_summary,
  bool_or(f.trust = 'conflict')     as has_conflict,
  bool_or(f.trust = 'needs_review') as has_needs_review
from contracts c
left join vendors v on v.id = c.vendor_id
left join extracted_fields f on f.contract_id = c.id and f.is_current
group by c.org_id, c.id, v.id;
--> statement-breakpoint
-- Note: for a field in conflict, two current values exist (AR and EN). The view's max() is only for listing;
-- the dates engine and UI read extracted_fields directly and apply the conflict rule (docs/05 §4).

create view v_events as
select e.org_id, e.contract_id, e.type, e.date, e.end_date, e.label, t.vendor_name, t.department,
       t.vendor_category, t.annual_value
from contract_events e join v_contract_terms t on t.contract_id = e.contract_id;
--> statement-breakpoint

create view v_obligations as
select o.org_id, o.contract_id, o.title, o.type, o.direction, o.due_date, o.amount, o.done_at,
       t.vendor_name, t.department
from obligations o join v_contract_terms t on t.contract_id = o.contract_id;

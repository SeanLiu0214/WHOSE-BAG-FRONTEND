-- Create the whose_bag_member login using the database administrator before running this file.
begin;
grant usage on schema whose_bag to whose_bag_member;
grant select on whose_bag.members to whose_bag_member;
grant insert (clerk_user_id, name, email, phone, gender, birthday, registration_source, providers,
  email_verified, phone_verified, terms_version, privacy_version, marketing_opt_in, last_login_at)
  on whose_bag.members to whose_bag_member;
grant update (name, email, phone, gender, birthday, providers, email_verified, phone_verified,
  marketing_opt_in, last_login_at) on whose_bag.members to whose_bag_member;
commit;

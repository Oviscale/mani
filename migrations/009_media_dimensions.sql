-- Intrinsic pixel size of an entity's lead image.
--
-- The hero crops its image to fill roughly 1440x560 CSS pixels with
-- `object-fit: cover`, and Wikimedia Commons never upscales a thumbnail, so an
-- original smaller than that box is stretched by the browser. Without the
-- intrinsic size stored, the renderer cannot tell a 4000px photograph from a
-- 149px one and treats both the same.
--
-- Measured 1 January 2027 over the 203 approved images whose size the Commons API
-- returned: 101 are scaled up at all, 59 by more than 2x, 17 by more than 3x and 7
-- by more than 5x. src/lib/media/hero-fit.ts reads these two columns and shows an
-- image whole rather than stretched once the factor passes 2x.
--
-- Both stay nullable: a size that has not been resolved is not zero, and
-- heroFit treats null as "crop as before" rather than guessing.
alter table entities add column if not exists media_width int;
alter table entities add column if not exists media_height int;

alter table entities drop constraint if exists entities_media_dims_chk;
alter table entities add constraint entities_media_dims_chk
  check (
    (media_width is null or media_width > 0)
    and (media_height is null or media_height > 0)
  );

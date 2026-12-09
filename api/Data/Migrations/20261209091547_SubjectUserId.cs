using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace api.Data.Migrations
{
    /// <inheritdoc />
    public partial class SubjectUserId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_subjects_name",
                table: "subjects");

            migrationBuilder.AddColumn<int>(
                name: "user_id",
                table: "subjects",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            // Existing subjects have no owner: assign them to user 3, or delete them
            // (with their recordings; processing_results cascade) if that user does not exist.
            migrationBuilder.Sql("""
                DO $$
                BEGIN
                    IF EXISTS (SELECT 1 FROM "AspNetUsers" WHERE id = 3) THEN
                        UPDATE subjects SET user_id = 3;
                    ELSE
                        DELETE FROM recordings WHERE subject_id IN (SELECT id FROM subjects);
                        DELETE FROM subjects;
                    END IF;
                END $$;
                """);

            migrationBuilder.CreateIndex(
                name: "ix_subjects_user_id_name",
                table: "subjects",
                columns: new[] { "user_id", "name" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "fk_subjects_users_user_id",
                table: "subjects",
                column: "user_id",
                principalTable: "AspNetUsers",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_subjects_users_user_id",
                table: "subjects");

            migrationBuilder.DropIndex(
                name: "ix_subjects_user_id_name",
                table: "subjects");

            migrationBuilder.DropColumn(
                name: "user_id",
                table: "subjects");

            migrationBuilder.CreateIndex(
                name: "ix_subjects_name",
                table: "subjects",
                column: "name",
                unique: true);
        }
    }
}

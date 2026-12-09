using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace api.Data.Migrations
{
    /// <inheritdoc />
    public partial class Renames : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameColumn(
                name: "note_path",
                table: "recordings",
                newName: "transcript_path");

            migrationBuilder.RenameColumn(
                name: "file_path",
                table: "recordings",
                newName: "recording_path");

            migrationBuilder.RenameIndex(
                name: "ix_recordings_note_path",
                table: "recordings",
                newName: "ix_recordings_transcript_path");

            migrationBuilder.RenameIndex(
                name: "ix_recordings_file_path",
                table: "recordings",
                newName: "ix_recordings_recording_path");

            migrationBuilder.AddColumn<string>(
                name: "notes_path",
                table: "recordings",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "notes_path",
                table: "recordings");

            migrationBuilder.RenameColumn(
                name: "transcript_path",
                table: "recordings",
                newName: "note_path");

            migrationBuilder.RenameColumn(
                name: "recording_path",
                table: "recordings",
                newName: "file_path");

            migrationBuilder.RenameIndex(
                name: "ix_recordings_transcript_path",
                table: "recordings",
                newName: "ix_recordings_note_path");

            migrationBuilder.RenameIndex(
                name: "ix_recordings_recording_path",
                table: "recordings",
                newName: "ix_recordings_file_path");
        }
    }
}

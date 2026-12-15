using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace api.Data.Migrations
{
    /// <inheritdoc />
    public partial class GUIDSwitch : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_recordings_recording_path",
                table: "recordings");

            migrationBuilder.DropIndex(
                name: "ix_recordings_transcript_path",
                table: "recordings");

            migrationBuilder.DropColumn(
                name: "notes_path",
                table: "recordings");

            migrationBuilder.DropColumn(
                name: "script_path",
                table: "recordings");

            migrationBuilder.DropColumn(
                name: "transcript_path",
                table: "recordings");

            migrationBuilder.RenameColumn(
                name: "recording_path",
                table: "recordings",
                newName: "file_guid");

            migrationBuilder.AddColumn<string>(
                name: "extension",
                table: "recordings",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "last_change",
                table: "recordings",
                type: "timestamp with time zone",
                nullable: false,
                defaultValue: new DateTimeOffset(new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)));

            migrationBuilder.AddColumn<int>(
                name: "recording_state",
                table: "recordings",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "extension",
                table: "recordings");

            migrationBuilder.DropColumn(
                name: "last_change",
                table: "recordings");

            migrationBuilder.DropColumn(
                name: "recording_state",
                table: "recordings");

            migrationBuilder.RenameColumn(
                name: "file_guid",
                table: "recordings",
                newName: "recording_path");

            migrationBuilder.AddColumn<string>(
                name: "notes_path",
                table: "recordings",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "script_path",
                table: "recordings",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "transcript_path",
                table: "recordings",
                type: "text",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_recordings_recording_path",
                table: "recordings",
                column: "recording_path",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_recordings_transcript_path",
                table: "recordings",
                column: "transcript_path",
                unique: true);
        }
    }
}

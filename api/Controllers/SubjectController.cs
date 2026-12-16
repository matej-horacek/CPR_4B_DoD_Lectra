using api.Models;
using api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace api.Controllers
{
    [ApiController, Route("subjects"), Authorize]
    public class SubjectController(SubjectService subjectService) : Controller
    {
        [HttpGet]
        public async Task<IEnumerable<SubjectDTO>> GetAll(CancellationToken ct) =>
            (await subjectService.GetSubjectsAsync(User.GetUserId(), ct)).Select(s => s.Dto());

        [HttpGet("{id}")]
        public async Task<SubjectDTO> Get(int id, CancellationToken ct) =>
            (await subjectService.GetSubjectByIdAsync(id, User.GetUserId(), ct)).Dto();

        [HttpPost]
        public async Task<IActionResult> Create(string name, CancellationToken ct)
        {
            var createdSubject = await subjectService.CreateSubjectAsync(name, User.GetUserId(), ct);
            return CreatedAtAction(nameof(Get), new { id = createdSubject.Id }, createdSubject.Dto());
        }

        [HttpPatch("{id}")]
        public async Task<IActionResult> Update(int id, [FromBody] RenameSubjectRequest request, CancellationToken ct)
        {
            var updatedSubject = await subjectService.RenameSubjectAsync(id, request.NewName, User.GetUserId(), ct);
            return Ok(updatedSubject.Dto());
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> Delete(int id, CancellationToken ct)
        {
            await subjectService.DeleteSubjectAsync(id, User.GetUserId(), ct);
            return NoContent();
        }
    }
}

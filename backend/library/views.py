from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Drill, PracticePlan, Shape, Skill
from .serializers import DrillSerializer, PracticePlanSerializer, ShapeSerializer, SkillSerializer


class LibraryView(APIView):
    """The whole coaching library in one read. It is public: it holds no team data."""

    permission_classes = [AllowAny]

    def get(self, request):
        plans = PracticePlan.objects.prefetch_related("activities__drill")
        return Response(
            {
                "drills": DrillSerializer(Drill.objects.all(), many=True).data,
                "plans": PracticePlanSerializer(plans, many=True).data,
                "skills": SkillSerializer(Skill.objects.all(), many=True).data,
                "shapes": ShapeSerializer(Shape.objects.all(), many=True).data,
            }
        )
